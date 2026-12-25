import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getFirestore, doc, onSnapshot, collection, addDoc, deleteDoc, getDocs,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const CFG = {
  apiKey: 'AIzaSyA1kIpuNgIs5DBPC-9jwnXhtRjoDKTSzp4',
  authDomain: 'tabarak-academy.firebaseapp.com',
  projectId: 'tabarak-academy',
  storageBucket: 'tabarak-academy.firebasestorage.app',
  messagingSenderId: '411598285045',
  appId: '1:411598285045:web:382a220bc2ea6e50bb3dbc',
};

const $ = (id) => document.getElementById(id);
const ST = {
  code: '', db: null, FS: null, ref: null,
  base: null, ops: [], mine: [], myDocs: [],
  allowWrite: false, ct: null, alive: true, lastClear: 0,
  color: '#d62828', wfrac: 0.009, cur: null, unsubDoc: null, unsubOps: null, unsubInk: null,
  sound: true,
};

function status(txt, ok) {
  $('stState').textContent = txt;
  $('stDot').classList.toggle('on', !!ok);
}
function showMsg(txt) {
  $('stMsgText').textContent = txt;
  $('stMsg').hidden = false;
}
function hideMsg() { $('stMsg').hidden = true; }

/* ---------------- sizing / drawing ---------------- */
function dpr() { return window.devicePixelRatio || 1; }
function boardSize() {
  const wrap = $('stBoardWrap');
  const ar = ST.base ? (ST.base.rw / ST.base.rh) : 4 / 3;
  let W = wrap.clientWidth - 2, H = wrap.clientHeight - 2;
  if (!W || !H) return { w: 1, h: 1 };
  let w = W, h = w / ar;
  if (h > H) { h = H; w = h * ar; }
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
}
function layout() {
  const { w, h } = boardSize();
  const b = $('stBoard');
  b.style.width = w + 'px'; b.style.height = h + 'px';
  [$('stInk'), $('stMine')].forEach(cv => {
    cv.width = Math.round(w * dpr()); cv.height = Math.round(h * dpr());
    cv.style.width = w + 'px'; cv.style.height = h + 'px';
  });
  redrawInk(); redrawMine();
}
function worldCtx(cv) {
  const ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  if (!ST.base) return ctx;
  const k = (boardSize().w / ST.base.rw) * ST.base.vz;
  ctx.setTransform(dpr() * k, 0, 0, dpr() * k, -ST.base.vx * dpr() * k, -ST.base.vy * dpr() * k);
  return ctx;
}
function redrawInk() {
  const cv = $('stInk'); if (!cv) return;
  const ctx = worldCtx(cv);
  ST.ops.forEach(o => {
    if (o.k !== 's' && o.k !== 'p') return;
    if (!ST.base || o.seq <= ST.base.seq) return;
    ctDrawStroke(ctx, o.s, 1, 0, 0);
  });
  if (ST.cur) ctDrawStroke(ctx, ST.cur, 1, 0, 0);
}
function redrawMine() {
  const cv = $('stMine'); if (!cv) return;
  const ctx = worldCtx(cv);
  ST.mine.forEach(s => ctDrawStroke(ctx, s, 1, 0, 0));
  if (ST.myCur) ctDrawStroke(ctx, ST.myCur, 1, 0, 0);
}

/* ---------------- session ---------------- */
function open(code) {
  ST.code = code;
  const app = initializeApp(CFG, 'live-student');
  const db = getFirestore(app);
  ST.db = db;
  ST.ref = doc(db, 'sessions', code);
  status('بنتوصل…', false);

  ST.unsubDoc = onSnapshot(ST.ref, (snap) => {
    if (!snap.exists()) { status('الكود مش موجود', false); showMsg('الكود ده مش موجود. اتأكد منه مع المدرس.'); return; }
    const d = snap.data();
    if (d.alive === false) { status('الدرس خلص', false); showMsg('الدرس ده خلص. اطلب من المدرس رابط جديد.'); return; }
    status('متصل', true);
    hideMsg();
    if (d.name && d.name !== 'المدرس') $('stSub').textContent = 'مع ' + d.name;
    // child tools
    let tools = null;
    try { tools = d.tools ? JSON.parse(d.tools) : null; } catch (e) { tools = null; }
    if (ST.ct && tools) ST.ct.apply(tools, true);
    if (typeof d.showTools === 'boolean') { $('stTools').hidden = !d.showTools; layout(); }
    // writing permission
    const allow = !!d.allowWrite;
    if (allow !== ST.allowWrite) {
      ST.allowWrite = allow;
      $('stBar').hidden = !allow;
      $('stMine').style.pointerEvents = allow ? 'auto' : 'none';
      if (allow) toast('المدرس سمحلك تكتب على السبورة ✏️');
    }
    // teacher cleared the student's ink
    if (d.inkClear && d.inkClear !== ST.lastClear) {
      ST.lastClear = d.inkClear;
      ST.mine = []; ST.myDocs = []; redrawMine();
    }
    // board picture
    if (d.base && (!ST.base || d.base.seq !== ST.base.seq || d.base.d !== ST.base.d)) {
      applyBase(d.base);
    }
  }, (e) => {
    status('مش قادر أوصل', false);
    showMsg('في مشكلة في الاتصال بالإنترنت. جرّب تحدّث الصفحة.');
  });

  ST.unsubOps = onSnapshot(collection(db, 'sessions', code, 'ops'), (snap) => {
    let added = false;
    snap.docChanges().forEach(ch => {
      if (ch.type !== 'added') return;
      const d = ch.doc.data();
      if (d && Array.isArray(d.ops)) { ST.ops.push(...d.ops); added = true; }
    });
    if (ST.ops.length > 4000) ST.ops = ST.ops.slice(-2000);
    if (added) redrawInk();
  }, () => { });

  ST.unsubInk = onSnapshot(collection(db, 'sessions', code, 'ink'), (snap) => {
    snap.docChanges().forEach(ch => {
      if (ch.type === 'removed' && ST.myDocs.includes(ch.doc.id)) {
        ST.myDocs = ST.myDocs.filter(x => x !== ch.doc.id);
        redrawMine();
      }
    });
  }, () => { });
}

function applyBase(b) {
  const im = $('stFrame');
  ST.base = b;
  ST.ops = ST.ops.filter(o => o.seq > b.seq);
  im.onload = () => { layout(); redrawInk(); redrawMine(); };
  im.src = b.d;
  if (im.complete) { layout(); redrawInk(); redrawMine(); }
}

/* ---------------- writing ---------------- */
function toWorld(e) {
  const cv = $('stMine');
  const r = cv.getBoundingClientRect();
  const k = (r.width / ST.base.rw) * ST.base.vz;
  return [ST.base.vx + (e.clientX - r.left) / k, ST.base.vy + (e.clientY - r.top) / k];
}
function wirePen() {
  const cv = $('stMine');
  cv.style.touchAction = 'none';
  cv.addEventListener('pointerdown', (e) => {
    if (!ST.allowWrite || !ST.base) return;
    e.preventDefault();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { }
    const [wx, wy] = toWorld(e);
    ST.myCur = { t: 'pen', c: ST.color, w: ST.wfrac * ST.base.rw / ST.base.vz, p: [wx, wy] };
    redrawMine();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ST.myCur) return;
    e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach(x => {
      const [wx, wy] = toWorld(x);
      const p = ST.myCur.p, n = p.length;
      if (Math.abs(wx - p[n - 2]) + Math.abs(wy - p[n - 1]) > 1.2) p.push(wx, wy);
    });
    redrawMine();
  });
  const end = () => {
    if (!ST.myCur) return;
    const s = ST.myCur; ST.myCur = null;
    if (s.p.length < 2) return;
    ST.mine.push(s);
    redrawMine();
    addDoc(collection(ST.db, 'sessions', ST.code, 'ink'), { s, at: Date.now() })
      .then(r => { ST.myDocs.push(r.id); })
      .catch(() => toast('الكتابة مش راضية تتبعت — اتأكد من النت'));
  };
  cv.addEventListener('pointerup', end);
  cv.addEventListener('pointercancel', end);
  cv.addEventListener('pointerleave', end);
}

function toast(msg, ms) {
  let t = document.getElementById('stToast');
  if (!t) { t = document.createElement('div'); t.id = 'stToast'; document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms || 2600);
}

/* ---------------- boot ---------------- */
(function boot() {
  const p = new URLSearchParams(location.search);
  const code = ctCleanCode(p.get('c') || p.get('code') || '');
  const toolsHost = $('stTools');
  ST.ct = ctMount(toolsHost, { editable: false, sound: true });

  $('stForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const c = ctCleanCode($('stCode').value);
    if (c.length < 6) { $('stMsgText').textContent = 'الكود لازم يكون ٨ حروف/أرقام. جرّب تاني.'; return; }
    location.search = '?c=' + c;
  });
  $('stSound').onclick = () => {
    ST.sound = !ST.sound;
    window.CT_QUIET = !ST.sound;
    $('stSound').textContent = ST.sound ? '🔊' : '🔇';
  };
  document.querySelectorAll('.st-c').forEach(b => {
    b.onclick = () => {
      ST.color = b.dataset.c;
      document.querySelectorAll('.st-c').forEach(x => x.classList.toggle('on', x === b));
    };
  });
  document.querySelectorAll('.st-c')[0].classList.add('on');
  $('stSize').onclick = () => {
    const sizes = [0.005, 0.009, 0.016];
    const i = (sizes.indexOf(ST.wfrac) + 1) % sizes.length;
    ST.wfrac = sizes[i];
    $('stSize').textContent = ['✏️', '🖊️', '🖍️'][i];
  };
  $('stUndo').onclick = async () => {
    const s = ST.mine.pop(); redrawMine();
    const id = ST.myDocs.pop();
    if (id) { try { await deleteDoc(doc(ST.db, 'sessions', ST.code, 'ink', id)); } catch (e) { } }
  };
  $('stClearMine').onclick = async () => {
    ST.mine = []; redrawMine();
    const ids = ST.myDocs.slice(); ST.myDocs = [];
    await Promise.all(ids.map(id => deleteDoc(doc(ST.db, 'sessions', ST.code, 'ink', id)).catch(() => { })));
  };
  wirePen();
  window.addEventListener('resize', layout);
  if (window.ResizeObserver) { new ResizeObserver(layout).observe($('stBoardWrap')); new ResizeObserver(layout).observe($('stTools')); }

  if (!code || code.length < 6) { showMsg('اكتب الكود اللي المدرس بعتهولك.'); status('مستني الكود', false); return; }
  hideMsg();
  try { open(code); } catch (e) { showMsg('مش قادر أفتح الدرس: ' + (e.message || e)); }
})();

window.__ST = ST;  /* handy for support: shows the live state */
