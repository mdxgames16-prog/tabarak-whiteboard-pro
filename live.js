'use strict';
/* Tabarak live lesson — teacher side.
   A teacher starts a lesson, gets a code/link, and the student opens it on any
   device with no account. The board is mirrored as a picture plus live pen
   strokes; the child tools (timer, repetition, points, traffic light, dice) are
   mirrored too, and the student can write on the board when the teacher allows it.

   Nothing here touches the existing whiteboard code: it only reads BD / pg()
   and draws on its own layers. */

const LIVE_FB_CFG = {
  apiKey: 'AIzaSyA1kIpuNgIs5DBPC-9jwnXhtRjoDKTSzp4',
  authDomain: 'tabarak-academy.firebaseapp.com',
  projectId: 'tabarak-academy',
  storageBucket: 'tabarak-academy.firebasestorage.app',
  messagingSenderId: '411598285045',
  appId: '1:411598285045:web:382a220bc2ea6e50bb3dbc',
};

const LIVE = {
  on: false, code: '', st: null, ct: null,
  db: null, FS: null,
  seq: 0, opQ: [], flushing: false, opDocs: [],
  pollT: 0, baseT: 0, lastStrokes: 0, lastCur: 0, lastSig: '',
  stuCv: null, stu: [], allowWrite: false, showTools: true,
  unsubInk: null, name: '', panelEl: null, warnAt: 0, errCount: 0,
};

let _fbLive = null;
async function liveInit() {
  if (_fbLive) return _fbLive;
  const appM = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js');
  const fsM = await import('https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js');
  let app;
  try { app = appM.getApp('tabarak-live'); } catch (e) { app = appM.initializeApp(LIVE_FB_CFG, 'tabarak-live'); }
  _fbLive = { db: fsM.getFirestore(app), FS: fsM, app };
  return _fbLive;
}

function liveDoc() { return LIVE.FS.doc(LIVE.db, 'sessions', LIVE.code); }
function liveLink() { try { return new URL('live.html?c=' + LIVE.code, location.href).href; } catch (e) { return 'live.html?c=' + LIVE.code; } }
function liveTeacherName() {
  try { if (window.TA_SYNC && TA_SYNC.ready && TA_SYNC.name) return TA_SYNC.name; } catch (e) { }
  return 'المدرس';
}
function liveWarn(e) {
  LIVE.errCount++;
  const now = Date.now();
  if (now - LIVE.warnAt < 8000) return;
  LIVE.warnAt = now;
  if (LIVE.errCount > 3) toast('الاتصال بالدرس المباشر ضعيف — جرّب تقفل الدرس وتفتحه تاني', 6000);
}

/* ---------------- picture of the board ---------------- */
const liveImgs = new Map();
function liveLoadImg(src) {
  if (liveImgs.has(src)) return liveImgs.get(src);
  const im = new Image();
  const p = new Promise((res) => { im.onload = () => res(im); im.onerror = () => res(null); });
  im.src = src;
  liveImgs.set(src, p);
  return p;
}

async function liveCapture(targetCv, outScale) {
  if (!BD.stage || !BD.bgCv) return null;
  const r = BD.stage.getBoundingClientRect();
  if (!r.width || !r.height) return null;
  const maxW = 900;
  const sc = Math.min(outScale || 1, maxW / r.width);
  const W = Math.max(2, Math.round(r.width * sc)), H = Math.max(2, Math.round(r.height * sc));
  const cv = targetCv || document.createElement('canvas'); cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = BOARD_BG[BD.bg] || '#fff'; ctx.fillRect(0, 0, W, H);
  try { ctx.drawImage(BD.bgCv, 0, 0, BD.bgCv.width, BD.bgCv.height, 0, 0, W, H); } catch (e) { }
  try { ctx.drawImage(BD.inkCv, 0, 0, BD.inkCv.width, BD.inkCv.height, 0, 0, W, H); } catch (e) { }

  const v = BD.view;
  const k = sc * v.z;                       // world units -> frame pixels
  const P = pg();
  for (const o of P.objects) {
    const x = (o.x - v.x) * k, y = (o.y - v.y) * k, w = o.w * k;
    if (x > W || y > H || x + w < 0 || y < -200) continue;
    ctx.save();
    if (o.kind === 'image') {
      const im = await liveLoadImg(o.dataURL);
      const h = w * (o.ratio || 0.7);
      if (im) { try { ctx.drawImage(im, x, y, w, h); } catch (e) { } }
      else { ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, h); }
    } else if (o.kind === 'ayah') {
      const row = (window.AYAT && window.ayahIndex) ? AYAT[ayahIndex.get(o.s + ':' + o.a)] : null;
      const pad = 10 * k;
      ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = '#c9a44a'; ctx.lineWidth = Math.max(1, 1.5 * k);
      const ar = row ? (row[4] + ' ﴿' + o.a + '﴾') : '';
      const en = (o.en && row) ? row[6] : '';
      const fs1 = Math.max(9, 22 * k), fs2 = Math.max(6, 10 * k);
      ctx.font = fs1 + 'px "Amiri Quran","Amiri",serif';
      const words = ar.split(/\s+/), lines = []; let line = '';
      words.forEach(wd => {
        const t = line ? line + ' ' + wd : wd;
        if (ctx.measureText(t).width > w - pad * 2 && line) { lines.push(line); line = wd; } else line = t;
      });
      if (line) lines.push(line);
      ctx.font = fs2 + 'px "Segoe UI",sans-serif';
      const elines = [];
      if (en) {
        let l2 = '';
        en.split(/\s+/).forEach(wd => { const t = l2 ? l2 + ' ' + wd : wd; if (ctx.measureText(t).width > w - pad * 2 && l2) { elines.push(l2); l2 = wd; } else l2 = t; });
        if (l2) elines.push(l2);
      }
      const hh = pad * 2 + lines.length * fs1 * 1.5 + (elines.length ? elines.length * fs2 * 1.4 + 6 * k : 0) + fs2 * 1.6;
      if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, hh, 8 * k); ctx.fill(); ctx.stroke(); }
      else { ctx.fillRect(x, y, w, hh); ctx.strokeRect(x, y, w, hh); }
      ctx.fillStyle = '#1e2a33'; ctx.textAlign = 'right'; ctx.direction = 'rtl'; ctx.textBaseline = 'top';
      ctx.font = fs1 + 'px "Amiri Quran","Amiri",serif';
      let ty = y + pad;
      lines.forEach(ln => { ctx.fillText(ln, x + w - pad, ty); ty += fs1 * 1.5; });
      if (elines.length) {
        ty += 4 * k; ctx.textAlign = 'left'; ctx.direction = 'ltr'; ctx.fillStyle = '#445';
        ctx.font = fs2 + 'px "Segoe UI",sans-serif';
        elines.forEach(ln => { ctx.fillText(ln, x + pad, ty); ty += fs2 * 1.4; });
      }
      if (row && window.META) { ctx.fillStyle = '#8a7639'; ctx.font = fs2 * 0.9 + 'px "Segoe UI",sans-serif'; ctx.textAlign = 'left'; ctx.direction = 'ltr'; ctx.fillText(META[o.s - 1][2] + ' ' + o.s + ':' + o.a, x + pad, y + hh - fs2 * 1.4); }
    } else if (o.kind === 'text') {
      const fs = Math.max(8, (o.size || 28) * k);
      ctx.font = fs + 'px "Segoe UI","Amiri",Tahoma,sans-serif';
      ctx.fillStyle = o.c || '#12304a'; ctx.textBaseline = 'top';
      const rtl = /[\u0600-\u06FF]/.test(o.text);
      ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left';
      let ty = y + 4 * k;
      String(o.text).split('\n').forEach(raw => {
        let l2 = '';
        const put = [];
        raw.split(/\s+/).forEach(wd => { const t = l2 ? l2 + ' ' + wd : wd; if (ctx.measureText(t).width > w - 10 * k && l2) { put.push(l2); l2 = wd; } else l2 = t; });
        if (l2) put.push(l2);
        put.forEach(ln => { ctx.fillText(ln, rtl ? x + w - 5 * k : x + 5 * k, ty); ty += fs * 1.4; });
      });
    } else if (o.kind === 'youtube') {
      ctx.fillStyle = '#111'; ctx.fillRect(x, y, w, w * 9 / 16);
      ctx.fillStyle = '#f00';
      ctx.beginPath(); ctx.arc(x + w / 2, y + w * 9 / 32, Math.max(6, w * 0.09), 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath();
      const cx = x + w / 2, cy = y + w * 9 / 32, s2 = Math.max(4, w * 0.04);
      ctx.moveTo(cx - s2 * 0.6, cy - s2); ctx.lineTo(cx - s2 * 0.6, cy + s2); ctx.lineTo(cx + s2, cy); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  /* the class timer, drawn onto the same picture so students see the countdown */
  try { if (typeof timerDrawOnCanvas === 'function') timerDrawOnCanvas(ctx, W, H, k); } catch (e) { }

  let d;
  if (targetCv) return { cv, vx: v.x, vy: v.y, vz: v.z, rw: r.width, rh: r.height };
  try { d = cv.toDataURL('image/jpeg', 0.6); } catch (e) { return null; }
  return { d, vx: v.x, vy: v.y, vz: v.z, rw: r.width, rh: r.height };
}

/* ---------------- publishing ---------------- */
async function liveBase() {
  if (!LIVE.on) return;
  clearTimeout(LIVE.baseT); LIVE.baseT = 0;
  try {
    const b = await liveCapture();
    if (!b || !LIVE.on) return;
    b.seq = LIVE.seq;
    await LIVE.FS.setDoc(liveDoc(), { base: b, at: Date.now(), alive: true }, { merge: true });
    LIVE.errCount = 0;
  } catch (e) { liveWarn(e); }
}
function liveBaseSoon(ms) {
  if (LIVE.baseT) return;
  LIVE.baseT = setTimeout(liveBase, ms || 450);
}
function liveQueue(op) { op.seq = ++LIVE.seq; LIVE.opQ.push(op); }

async function liveFlush() {
  if (LIVE.flushing || !LIVE.opQ.length || !LIVE.on) return;
  const ops = LIVE.opQ.splice(0, LIVE.opQ.length);
  const id = String(LIVE.seq).padStart(9, '0');
  LIVE.flushing = true;
  try {
    await LIVE.FS.setDoc(LIVE.FS.doc(LIVE.db, 'sessions', LIVE.code, 'ops', id), { ops, at: Date.now() });
    LIVE.opDocs.push(id);
    if (LIVE.opDocs.length > 30) {
      const old = LIVE.opDocs.splice(0, LIVE.opDocs.length - 30);
      old.forEach(x => LIVE.FS.deleteDoc(LIVE.FS.doc(LIVE.db, 'sessions', LIVE.code, 'ops', x)).catch(() => { }));
    }
    LIVE.errCount = 0;
  } catch (e) { liveWarn(e); }
  LIVE.flushing = false;
}

function livePoll() {
  if (!LIVE.on || !BD.stage) return;
  const P = pg();
  if (!P) return;
  const n = P.strokes.length;
  if (n < LIVE.lastStrokes) { liveQueue({ k: 'c' }); liveBaseSoon(80); }
  else if (n > LIVE.lastStrokes) {
    for (let i = LIVE.lastStrokes; i < n; i++) liveQueue({ k: 's', s: P.strokes[i] });
  }
  LIVE.lastStrokes = n;

  const now = Date.now();
  if (BD.cur && BD.cur.p && BD.cur.p.length > 3 && now - LIVE.lastCur > 600) {
    LIVE.lastCur = now; liveQueue({ k: 'p', s: BD.cur });
  }
  const objs = P.objects.map(o => o.id + ':' + Math.round(o.x) + ',' + Math.round(o.y) + ',' + Math.round(o.w)).join(';');
  const sig = [BD.i, BD.view.x.toFixed(1), BD.view.y.toFixed(1), BD.view.z.toFixed(3), objs].join('|');
  if (sig !== LIVE.lastSig) {
    LIVE.lastSig = sig;
    if (LIVE.lastStrokes) liveBaseSoon(400);
  }
  liveDrawStu();
  liveFlush();
}

/* ---------------- student ink ---------------- */
function liveAddStuCanvas() {
  if (LIVE.stuCv || !BD.stage) return;
  const cv = document.createElement('canvas');
  cv.className = 'padcv stuinkcv';
  BD.stage.append(cv);
  LIVE.stuCv = cv;
  liveSizeStu();
  new ResizeObserver(liveSizeStu).observe(BD.stage);
}
function liveSizeStu() {
  const cv = LIVE.stuCv; if (!cv || !BD.stage) return;
  const r = BD.stage.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.round(r.width * dpr));
  cv.height = Math.max(1, Math.round(r.height * dpr));
  cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  liveDrawStu();
}
function liveDrawStu() {
  const cv = LIVE.stuCv; if (!cv) return;
  const ctx = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1, v = BD.view;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(dpr * v.z, 0, 0, dpr * v.z, -v.x * dpr * v.z, -v.y * dpr * v.z);
  LIVE.stu.forEach(it => {
    const s = it.s;
    if (!s || !s.p) return;
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = s.c || '#1565c0'; ctx.fillStyle = s.c || '#1565c0';
    ctx.lineWidth = s.w || 4;
    ctx.beginPath();
    const P = s.p;
    if (P.length <= 2) { ctx.arc(P[0], P[1], Math.max(0.5, ctx.lineWidth / 2), 0, 7); ctx.fill(); }
    else {
      ctx.moveTo(P[0], P[1]);
      for (let i = 2; i < P.length - 2; i += 2) {
        const mx = (P[i] + P[i + 2]) / 2, my = (P[i + 1] + P[i + 3]) / 2;
        ctx.quadraticCurveTo(P[i], P[i + 1], mx, my);
      }
      ctx.lineTo(P[P.length - 2], P[P.length - 1]); ctx.stroke();
    }
    ctx.restore();
  });
}
function liveWatchInk() {
  if (LIVE.unsubInk) LIVE.unsubInk();
  const col = LIVE.FS.collection(LIVE.db, 'sessions', LIVE.code, 'ink');
  LIVE.unsubInk = LIVE.FS.onSnapshot(col, (snap) => {
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed') { LIVE.stu = LIVE.stu.filter(x => x.id !== ch.doc.id); return; }
      const d = ch.doc.data();
      if (!d || !d.s) return;
      const ix = LIVE.stu.findIndex(x => x.id === ch.doc.id);
      if (ix >= 0) LIVE.stu[ix].s = d.s; else LIVE.stu.push({ id: ch.doc.id, s: d.s });
    });
    liveDrawStu();
  }, (e) => liveWarn(e));
}
async function liveClearStu(silent) {
  LIVE.stu = []; liveDrawStu();
  try {
    await LIVE.FS.setDoc(liveDoc(), { inkClear: Date.now(), at: Date.now() }, { merge: true });
  } catch (e) { liveWarn(e); }
  try {
    const snap = await LIVE.FS.getDocs(LIVE.FS.collection(LIVE.db, 'sessions', LIVE.code, 'ink'));
    await Promise.all(snap.docs.map(d => LIVE.FS.deleteDoc(d.ref)));
  } catch (e) { liveWarn(e); }
  if (!silent) toast('تمسح كتابة الطالب ✓');
}

/* ---------------- child tools on the board ---------------- */
function liveMountTools() {
  const host = document.getElementById('boardView');
  if (!host) return;
  let layer = document.getElementById('liveTools');
  if (!layer) { layer = document.createElement('div'); layer.id = 'liveTools'; host.append(layer); }
  if (!LIVE.ct) {
    LIVE.st = LIVE.st || ctDefaultState();
    LIVE.ct = ctMount(layer, {
      editable: true, state: LIVE.st,
      onchange: (s) => { LIVE.st = s; livePushTools(); },
    });
  }
  layer.hidden = !LIVE.showTools;
}
let toolsTimer = 0;
function livePushTools() {
  clearTimeout(toolsTimer);
  toolsTimer = setTimeout(() => {
    if (!LIVE.on) return;
    LIVE.FS.setDoc(liveDoc(), { tools: JSON.stringify(LIVE.st), at: Date.now() }, { merge: true }).catch(liveWarn);
  }, 260);
}

/* ---------------- start / stop ---------------- */
async function liveOpenBoardFirst() {
  if (!BD.inited || S.view !== 'board') {
    await openBoard();
    await new Promise(r => setTimeout(r, 300));
  }
}

async function liveStart() {
  if (LIVE.on) { livePanel(); return; }
  toast('بجهّز الدرس المباشر…', 4000);
  try {
    const { db, FS } = await liveInit();
    LIVE.db = db; LIVE.FS = FS;
  } catch (e) {
    toast('مش قادر أوصل للإنترنت — الدرس المباشر محتاج نت', 5000);
    return;
  }
  await liveOpenBoardFirst();
  LIVE.code = ctNewCode(8);
  LIVE.st = ctDefaultState();
  LIVE.seq = 0; LIVE.opQ = []; LIVE.opDocs = []; LIVE.errCount = 0;
  LIVE.stu = []; LIVE.allowWrite = false; LIVE.showTools = true;
  LIVE.lastStrokes = pg().strokes.length;
  LIVE.lastCur = 0; LIVE.lastSig = '';
  try {
    await LIVE.FS.setDoc(liveDoc(), {
      t: Date.now(), at: Date.now(), name: liveTeacherName(), allowWrite: false,
      alive: true, tools: JSON.stringify(LIVE.st), seq: 0, base: null,
    });
  } catch (e) {
    toast('مش قادر أفتح الدرس — اتأكد من الإنترنت', 5000);
    return;
  }
  LIVE.on = true;
  try { if (innerWidth < 800) document.getElementById('side').classList.add('hide'); } catch (e) { }
  liveMountTools();
  liveAddStuCanvas();
  liveWatchInk();
  await liveBase();
  clearInterval(LIVE.pollT);
  LIVE.pollT = setInterval(livePoll, 350);
  livePanel();
}

async function liveStop(quiet) {
  if (!LIVE.on) return;
  LIVE.on = false;
  clearInterval(LIVE.pollT); LIVE.pollT = 0;
  clearTimeout(LIVE.baseT); LIVE.baseT = 0;
  clearTimeout(toolsTimer);
  if (LIVE.unsubInk) { try { LIVE.unsubInk(); } catch (e) { } LIVE.unsubInk = null; }
  try {
    const ops = await LIVE.FS.getDocs(LIVE.FS.collection(LIVE.db, 'sessions', LIVE.code, 'ops'));
    await Promise.all(ops.docs.map(d => LIVE.FS.deleteDoc(d.ref)));
    const ink = await LIVE.FS.getDocs(LIVE.FS.collection(LIVE.db, 'sessions', LIVE.code, 'ink'));
    await Promise.all(ink.docs.map(d => LIVE.FS.deleteDoc(d.ref)));
    await LIVE.FS.setDoc(liveDoc(), { alive: false, base: null, tools: JSON.stringify(LIVE.st), at: Date.now() }, { merge: true });
  } catch (e) { }
  LIVE.stu = []; liveDrawStu();
  if (LIVE.stuCv) { LIVE.stuCv.remove(); LIVE.stuCv = null; }
  if (LIVE.ct) { LIVE.ct.destroy(); LIVE.ct = null; }
  const layer = document.getElementById('liveTools');
  if (layer) layer.remove();
  if (!quiet) toast('خلص الدرس المباشر');
}

/* ---------------- the teacher's panel ---------------- */
function livePanel() {
  if (LIVE.panelEl) LIVE.panelEl.remove();
  const ov = el('div', { class: 'modalbk' });
  const box = el('div', { class: 'modal wide live-modal' });
  const code = LIVE.code;
  const link = liveLink();

  const linkBox = el('input', { class: 'live-link', readonly: 'readonly', dir: 'ltr' });
  linkBox.value = link;
  const copyBtn = el('button', {
    class: 'btn live-copy', text: '📋 انسخ الرابط', onclick: () => {
      linkBox.select();
      const done = () => toast('تم النسخ ✓ — ابعته للطالب');
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, () => { try { document.execCommand('copy'); done(); } catch (e) { } });
      else { try { document.execCommand('copy'); done(); } catch (e) { } }
    }
  });

  const allowCk = el('input', { type: 'checkbox' });
  allowCk.checked = LIVE.allowWrite;
  allowCk.onchange = () => {
    LIVE.allowWrite = allowCk.checked;
    LIVE.FS.setDoc(liveDoc(), { allowWrite: LIVE.allowWrite, at: Date.now() }, { merge: true }).catch(liveWarn);
    toast(LIVE.allowWrite ? 'الطالب يقدر يكتب على السبورة دلوقتي' : 'قفلت الكتابة للطالب');
  };
  const toolsCk = el('input', { type: 'checkbox' });
  toolsCk.checked = LIVE.showTools;
  toolsCk.onchange = () => {
    LIVE.showTools = toolsCk.checked;
    const layer = document.getElementById('liveTools');
    if (layer) layer.hidden = !LIVE.showTools;
    LIVE.FS.setDoc(liveDoc(), { showTools: LIVE.showTools, at: Date.now() }, { merge: true }).catch(liveWarn);
  };

  const status = el('div', { class: 'live-status' });
  const paintStatus = () => {
    status.textContent = LIVE.stu.length
      ? '✓ الطالب متصل — ' + LIVE.stu.length + ' خط مرسوم'
      : '⏳ مستني الطالب يفتح الرابط…';
  };
  paintStatus();

  box.append(
    el('h3', { text: '🔗 درس مباشر · Live lesson' }),
    el('p', { class: 'note', text: 'ابعت الرابط للطالب — يفتحه على أي جهاز من غير حساب ويشوف السبورة لحظة بلحظة.' }),
    el('div', { class: 'live-coderow' },
      el('div', { class: 'live-code', text: code }),
      el('div', { class: 'live-codewrap' }, el('div', { class: 'small muted', text: 'الكود لو حب يكتبه بنفسه' }))),
    linkBox, copyBtn,
    el('div', { class: 'live-sep' }),
    el('label', { class: 'live-opt' }, allowCk, el('span', { text: 'اسمح للطالب يكتب على السبورة' })),
    el('label', { class: 'live-opt' }, toolsCk, el('span', { text: 'أدوات الطفل ظاهرة (وقت، تكرار، نقاط، إشارة، نرد)' })),
    el('div', { class: 'row' },
      el('button', {
        class: 'btn alt', text: '🧽 امسح كتابة الطالب', onclick: () => liveClearStu()
      }),
      el('button', {
        class: 'btn alt', text: '🔄 حدّث صورة السبورة', onclick: () => { liveBase(); toast('تم التحديث'); }
      })),
    status,
    el('div', { class: 'live-sep' }),
    el('div', { class: 'row' },
      el('button', { class: 'btn', text: '✔ تمام', onclick: () => { ov.remove(); LIVE.panelEl = null; } }),
      el('button', { class: 'btn alt', text: '⏹ إنهاء الدرس', onclick: () => { ov.remove(); LIVE.panelEl = null; liveStop(); } })));

  ov.append(box);
  document.body.append(ov);
  LIVE.panelEl = ov;
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) { ov.remove(); LIVE.panelEl = null; } });
  const iv = setInterval(() => { if (!LIVE.panelEl) { clearInterval(iv); return; } paintStatus(); }, 1500);
}

/* ---------------- install the button in the side panel ---------------- */
(function liveInstall() {
  function addBtn() {
    if (document.getElementById('btnLive')) return;
    const anchor = document.getElementById('btnRecord');
    const b = el('button', { id: 'btnLive', class: 'gdbtn', title: 'Live lesson · درس مباشر' }, '🔗 درس مباشر · Live lesson');
    b.onclick = () => {
      if (LIVE.on) { livePanel(); return; }
      liveStart();
    };
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor);
    else {
      const side = document.getElementById('side');
      if (side) side.append(b);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBtn);
  else addBtn();
})();

window.addEventListener('beforeunload', () => { if (LIVE.on) liveStop(true); });

(function(){function move(){var b=document.getElementById('btnLive'),s=document.getElementById('side');if(!b||!s)return;if(b.className.indexOf('libitem')<0){b.className='libitem liveitem';b.innerHTML='<span>\uD83D\uDD17</span><div><b>\u062F\u0631\u0633 \u0645\u0628\u0627\u0634\u0631 \u00B7 Live lesson</b><small>\u0627\u0644\u0637\u0627\u0644\u0628 \u064A\u0641\u062A\u062D \u0631\u0627\u0628\u0637 \u0648\u064A\u0634\u0648\u0641 \u0627\u0644\u0633\u0628\u0648\u0631\u0629</small></div>';}if(s.firstElementChild!==b)s.insertBefore(b,s.firstElementChild);}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',move);else move();setTimeout(move,600);})();

(function(){function f(){var b=document.getElementById('btnLive');if(!b)return;b.innerHTML='<span>\uD83D\uDCFA</span><div><b>\u062F\u0631\u0633 \u0645\u0628\u0627\u0634\u0631 \u00B7 Live lesson</b><small>Student link \u00B7 live board \u00B7 child tools</small></div>';}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',f);else f();setTimeout(f,700);})();
