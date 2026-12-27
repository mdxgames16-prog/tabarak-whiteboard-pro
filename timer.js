'use strict';
/* Tabarak whiteboard — class timer.
   A small toolbar tool: pick 1, 2, 3, 5 or 10 minutes (or any number), start, pause, reset.
   While it runs a small pill sits at the top of the board and counts down; the live lesson
   draws the same number onto the picture the students see, and a clear chime marks the end. */

const TM = { total: 0, left: 0, endAt: 0, on: false, el: null, pop: null, tick: 0, done: 0 };

function tmEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function tmFmt(sec) {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60), r = s % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
}

/* ---------------- sound: three clear chimes, no files ---------------- */
function tmChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = tmChime.ac || (tmChime.ac = new AC());
    if (ac.state === 'suspended') ac.resume();
    const beep = (freq, when, dur, gain) => {
      const t = ac.currentTime + when;
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(t); o.stop(t + dur + 0.05);
    };
    beep(880, 0, 0.22, 0.34);
    beep(880, 0.28, 0.22, 0.34);
    beep(660, 0.56, 0.35, 0.34);
    beep(1046, 0.95, 0.7, 0.3);
  } catch (e) { }
}

/* ---------------- the countdown ---------------- */
function tmStart(sec) {
  if (sec) { TM.total = sec; TM.left = sec; }
  if (!TM.left) return;
  TM.endAt = Date.now() + TM.left * 1000;
  TM.on = true; TM.done = 0;
  tmShowPill();
  tmLoop();
  tmSyncBtn();
}
function tmPause() {
  if (!TM.on) return;
  TM.left = Math.max(0, (TM.endAt - Date.now()) / 1000);
  TM.on = false;
  clearTimeout(TM.tick);
  tmShowPill();
  tmSyncBtn();
}
function tmResume() { if (!TM.on && TM.left > 0) tmStart(); }
function tmReset() {
  TM.on = false; clearTimeout(TM.tick);
  TM.left = TM.total;
  TM.done = 0;
  if (TM.el) { TM.el.remove(); TM.el = null; }
  tmSyncBtn();
}
function tmStop() {
  TM.on = false; clearTimeout(TM.tick);
  TM.total = 0; TM.left = 0; TM.done = 0;
  if (TM.el) { TM.el.remove(); TM.el = null; }
  tmSyncBtn();
}
function tmLoop() {
  clearTimeout(TM.tick);
  const step = () => {
    if (!TM.on) return;
    const left = (TM.endAt - Date.now()) / 1000;
    TM.left = Math.max(0, left);
    tmShowPill();
    if (left <= 0) {
      TM.on = false; TM.done = 1;
      tmShowPill();
      tmChime();
      setTimeout(() => { if (TM.done && TM.el) TM.el.classList.remove('tm-ring'); }, 1200);
      setTimeout(() => { if (TM.done) tmStop(); }, 12000);
      return;
    }
    TM.tick = setTimeout(step, Math.min(1000, Math.max(120, (left % 1) * 1000 + 40)));
  };
  step();
}

/* where the toolbar ends, so nothing we add sits on top of his buttons */
function tmTopOffset(host) {
  const bar = host.querySelector('.padbar') || host.querySelector('#dbar');
  if (!bar) return 8;
  const hr = host.getBoundingClientRect(), br = bar.getBoundingClientRect();
  return Math.max(6, Math.round(br.bottom - hr.top) + 6);
}

/* ---------------- the pill that stays on the board ---------------- */
function tmHost() {
  /* the board is one view and an open book is another: the timer has to follow him into both */
  const doc = document.getElementById('docView');
  if (doc && !doc.hidden && doc.offsetParent !== null) return doc;
  return document.getElementById('boardView') || doc;
}
function tmShowPill() {
  const host = tmHost();
  if (!host) return;
  if (TM.el && TM.el.parentNode !== host) { TM.el.remove(); TM.el = null; TM.face = null; }
  if (!TM.el) {
    const pill = tmEl('div', 'tm-pill');
    const face = tmEl('button', 'tm-face');
    face.type = 'button';
    face.title = 'إيقاف مؤقت / متابعة · pause or resume';
    face.addEventListener('click', () => { if (TM.done) tmReset(); else if (TM.on) tmPause(); else tmResume(); });
    const kill = tmEl('button', 'tm-kill', '✕');
    kill.type = 'button';
    kill.title = 'إلغاء المؤقت · stop the timer';
    kill.addEventListener('click', () => tmStop());
    pill.append(face, kill);
    host.append(pill);
    TM.el = pill;
    TM.face = face;
  }
  TM.el.style.top = tmTopOffset(host) + 'px';
  tmSyncBtn();
  const face = TM.face;
  const txt = TM.done ? 'انتهى الوقت' : tmFmt(TM.left);
  if (face.textContent !== txt) face.textContent = txt;
  TM.el.classList.toggle('tm-run', !!TM.on && !TM.done);
  TM.el.classList.toggle('tm-pause', !TM.on && !TM.done && TM.left > 0);
  TM.el.classList.toggle('tm-ring', !!TM.done);
}

/* ---------------- the panel ---------------- */
function tmPanel() {
  if (TM.pop) { TM.pop.remove(); TM.pop = null; return; }
  const host = tmHost();
  if (!host) return;
  const pop = tmEl('div', 'tm-panel');
  pop.append(tmEl('div', 'tm-title', '⏱ مؤقت الحصة · Class timer'));

  const presets = tmEl('div', 'tm-presets');
  [1, 2, 3, 5, 10].forEach(min => {
    const b = tmEl('button', 'tm-preset', min + ' دقيقة');
    b.type = 'button';
    b.title = min + ' minutes';
    b.addEventListener('click', () => { tmStart(min * 60); tmPanel(); });
    presets.append(b);
  });
  pop.append(presets);

  const custom = tmEl('div', 'tm-custom');
  const num = tmEl('input', 'tm-num');
  num.type = 'number'; num.min = '1'; num.max = '180'; num.value = '4';
  num.inputMode = 'numeric';
  num.setAttribute('aria-label', 'دقائق');
  const go = tmEl('button', 'tm-go', 'ابدأ · start');
  go.type = 'button';
  go.addEventListener('click', () => {
    const v = Math.max(1, Math.min(180, Math.round(Number(num.value) || 0)));
    if (v) { tmStart(v * 60); tmPanel(); }
  });
  custom.append(num, tmEl('span', 'tm-unit', 'دقيقة'), go);
  pop.append(custom);

  const row = tmEl('div', 'tm-row');
  const pause = tmEl('button', 'tm-act', TM.on ? 'إيقاف مؤقت · pause' : 'متابعة · resume');
  pause.type = 'button';
  pause.addEventListener('click', () => { if (TM.on) tmPause(); else tmResume(); tmPanel(); });
  const reset = tmEl('button', 'tm-act', 'من الأول · reset');
  reset.type = 'button';
  reset.addEventListener('click', () => { tmReset(); tmPanel(); });
  const stop = tmEl('button', 'tm-act tm-stop', 'إلغاء · stop');
  stop.type = 'button';
  stop.addEventListener('click', () => { tmStop(); tmPanel(); });
  row.append(pause, reset, stop);
  pop.append(row);

  pop.style.top = tmTopOffset(host) + 'px';
  host.append(pop);
  TM.pop = pop;
  const off = (e) => {
    if (TM.pop && !TM.pop.contains(e.target) && !e.target.closest('[data-tm]')) {
      TM.pop.remove(); TM.pop = null;
      document.removeEventListener('pointerdown', off, true);
    }
  };
  document.addEventListener('pointerdown', off, true);
}

/* ---------------- toolbar ---------------- */
function tmInstall() {
  const row = document.querySelector('#boardView .padbar.col .padrow:nth-child(2)');
  if (!row || document.querySelector('[data-tm]')) return;
  const b = tmEl('button', 'ptool tm-tool', '⏱ مؤقت');
  b.type = 'button';
  b.dataset.tm = 'timer';
  b.title = 'مؤقت الحصة · Class timer';
  b.addEventListener('click', () => tmPanel());
  const anchor = row.firstChild;
  row.insertBefore(b, anchor);
}
/* the book view builds its own toolbar and rebuilds it on every page change */
function tmInstallDoc() {
  const bar = document.getElementById('dbar');
  if (!bar || bar.querySelector('[data-tm]')) return;
  const b = tmEl('button', 'tool tm-tool', '⏱ مؤقت');
  b.type = 'button';
  b.dataset.tm = 'timer';
  b.title = 'مؤقت الحصة · Class timer';
  b.addEventListener('click', () => tmPanel());
  bar.append(b);
}
function tmWrapDocUI() {
  if (typeof buildDocUI !== 'function' || buildDocUI.__tmWrapped) return;
  const orig = buildDocUI;
  const wrapped = function () {
    const r = orig.apply(this, arguments);
    try { tmInstallDoc(); tmSyncBtn(); } catch (e) { }
    return r;
  };
  wrapped.__tmWrapped = true;
  buildDocUI = wrapped;
}

function tmSyncBtn() {
  const live = TM.on && TM.left > 0;
  document.querySelectorAll('[data-tm]').forEach(b => {
    b.classList.toggle('tm-live', live);
    b.textContent = live ? '⏱ ' + tmFmt(TM.left) : '⏱ مؤقت';
  });
}

/* ---------------- what the students see in the live lesson ---------------- */
/* live.js paints the board into one picture; this puts the timer on that picture too, so the
   class sees the countdown even though the pill itself lives in the page, not on the canvas. */
function timerDrawOnCanvas(ctx, W, H, k) {
  if (!TM.left && !TM.done) return;
  const txt = TM.done ? 'انتهى الوقت' : tmFmt(TM.left);
  const fs = Math.max(14, Math.round(Math.min(W, H) * 0.055));
  ctx.save();
  ctx.font = '700 ' + fs + 'px "Segoe UI",Tahoma,Arial,sans-serif';
  const pad = Math.round(fs * 0.5);
  const w = Math.round(ctx.measureText(txt).width + pad * 2.4);
  const h = Math.round(fs * 1.7);
  const x = Math.round(W - w - pad), y = pad;
  ctx.fillStyle = TM.done ? '#d62828' : '#12304a';
  ctx.globalAlpha = 0.92;
  const r = Math.round(h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(txt, x + w / 2, y + h / 2 + 1);
  ctx.restore();
}

/* ---------------- style ---------------- */
(function () {
  const css = document.createElement('style');
  css.id = 'tmCSS';
  css.textContent = `
.tm-tool.tm-live{background:#12304a;color:#fff;border-color:#12304a;font-variant-numeric:tabular-nums}
.tm-pill{position:absolute;top:8px;right:8px;z-index:12;display:flex;align-items:center;
  gap:6px;background:#12304aee;color:#fff;border-radius:999px;padding:4px 6px 4px 4px;box-shadow:0 6px 18px #00000040}
.tm-face{border:0;background:transparent;color:#fff;font:800 18px/1 "Segoe UI",Tahoma,sans-serif;
  font-variant-numeric:tabular-nums;padding:6px 10px;border-radius:999px;min-width:74px}
.tm-pill.tm-pause .tm-face{color:#ffd977}
.tm-pill.tm-ring{background:#d62828ee}
.tm-pill.tm-ring .tm-face{font-size:15px;min-width:96px}
.tm-kill{border:0;background:#ffffff26;color:#fff;width:26px;height:26px;border-radius:50%;font-size:12px;line-height:1;padding:0}
.tm-panel{position:absolute;z-index:13;top:46px;left:50%;transform:translateX(-50%);width:min(340px,calc(100vw - 16px));
  background:#fff;border:1px solid #dcd7c9;border-radius:16px;box-shadow:0 16px 40px #0000003d;padding:10px}
.tm-title{font-size:12px;font-weight:800;color:#12304a;margin:2px 2px 8px}
.tm-presets{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-bottom:8px}
.tm-preset{border:1px solid #dcd7c9;background:#fdfcf8;border-radius:10px;padding:9px 2px;font-size:11px;font-weight:700;color:#12304a}
.tm-preset:hover{background:#e8f5fb;border-color:#1fa6d8}
.tm-preset:active{transform:scale(.95)}
.tm-custom{display:flex;align-items:center;gap:6px;margin-bottom:8px}
.tm-num{flex:1;min-width:0;border:1.5px solid #dcd7c9;border-radius:10px;padding:8px;font:700 15px "Segoe UI",Tahoma,sans-serif;text-align:center}
.tm-unit{font-size:11px;color:#6b7780;font-weight:700}
.tm-go{border:0;background:#1fa6d8;color:#fff;border-radius:10px;padding:9px 12px;font-weight:800;font-size:12px}
.tm-row{display:flex;gap:6px}
.tm-act{flex:1;border:1px solid #dcd7c9;background:#f7f5ef;color:#12304a;border-radius:10px;padding:9px 4px;font-size:11px;font-weight:700}
.tm-act.tm-stop{color:#d62828;border-color:#f3c9c9;background:#fdf2f2}
@media (max-width:520px){.tm-preset{font-size:10px;padding:9px 1px}.tm-act{font-size:10px}}
`;
  document.head.append(css);
})();

(function () {
  const boot = () => {
    tmInstall();
    tmWrapDocUI();
    tmInstallDoc();
    const host = document.getElementById('boardView');
    if (host && window.MutationObserver) {
      new MutationObserver(() => { if (!document.querySelector('[data-tm]')) tmInstall(); })
        .observe(host, { childList: true, subtree: true });
    }
    setTimeout(() => { tmWrapDocUI(); tmInstallDoc(); }, 1600);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1400);
})();
