'use strict';
/* Tabarak whiteboard — presentation tools: curtain (ستارة), spotlight (كشّاف), magnifier (عدسة).
   Additive: it only adds a layer over the board and three buttons to the board toolbar.
   The board, its pages and its strokes are never touched. */

const PRES = {
  layer: null, mode: null,           // 'curtain' | 'spot' | 'lens'
  curtainEl: null, spotEl: null, lensEl: null, pill: null,
  curtainH: 0.55,                    // fraction of the board height the curtain covers
  spot: { x: 0.5, y: 0.45, r: 0.18 },// fractions of the board
  lens: { x: 0.5, y: 0.5, zoom: 2.2 },
  lensCanvas: null, lensRaf: 0,
};

/* ---------------- helpers ---------------- */
function presStage() { try { return (typeof BD !== 'undefined' && BD.stage) ? BD.stage : null; } catch (e) { return null; } }
function presEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function presSize() {
  const s = presStage();
  if (!s) return { w: 1, h: 1 };
  const r = s.getBoundingClientRect();
  return { w: r.width, h: r.height };
}

function presLayer() {
  const stage = presStage();
  if (!stage) return null;
  if (!PRES.layer) {
    PRES.layer = presEl('div', 'pres-layer');
    stage.append(PRES.layer);
  }
  PRES.layer.hidden = !PRES.mode;
  return PRES.layer;
}

/* ---------------- the control pill ---------------- */
function presPill(buttons) {
  const stage = presStage();
  if (!stage) return null;
  if (PRES.pill) PRES.pill.remove();
  const pill = presEl('div', 'pres-pill');
  const hint = presEl('span', 'pres-phint', 'اضغط ✕ للرجوع للكتابة');
  buttons.forEach(b => {
    if (b === 'sep') { pill.append(presEl('span', 'pres-psep')); return; }
    const btn = presEl('button', 'pres-pbtn' + (b.on ? ' on' : ''), b.icon);
    btn.type = 'button';
    if (b.title) btn.title = b.title;
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); b.act(); });
    pill.append(btn);
  });
  pill.append(hint);
  stage.append(pill);
  PRES.pill = pill;
  return pill;
}
function presClearPill() { if (PRES.pill) { PRES.pill.remove(); PRES.pill = null; } }

/* ---------------- curtain ---------------- */
function presCurtain(on) {
  const stage = presStage();
  if (!stage) return;
  if (!on) { if (PRES.curtainEl) { PRES.curtainEl.remove(); PRES.curtainEl = null; } return; }
  if (!PRES.curtainEl) {
    const c = presEl('div', 'pres-curtain');
    const hem = presEl('div', 'pres-hem');
    const grip = presEl('div', 'pres-grip');
    grip.innerHTML = '<span class="pres-gripbar"></span><span class="pres-griptxt">اسحب لأعلى أو لأسفل</span><span class="pres-gripbar"></span>';
    c.append(hem, grip);
    PRES.layer.append(c);
    PRES.curtainEl = c;
    let drag = null;
    const startDrag = (e) => {
      e.preventDefault(); e.stopPropagation();
      drag = { y0: e.clientY, h0: PRES.curtainH };
      c.classList.add('dragging');
      try { grip.setPointerCapture(e.pointerId); } catch (err) { }
    };
    const moveDrag = (e) => {
      if (!drag) return;
      const h = presSize().h || 1;
      PRES.curtainH = Math.min(1, Math.max(0, drag.h0 + (e.clientY - drag.y0) / h));
      presPaintCurtain();
    };
    const endDrag = () => { drag = null; c.classList.remove('dragging'); };
    [grip, c].forEach(el2 => {
      el2.addEventListener('pointerdown', startDrag);
      el2.addEventListener('pointermove', moveDrag);
      el2.addEventListener('pointerup', endDrag);
      el2.addEventListener('pointercancel', endDrag);
    });
  }
  presPaintCurtain();
  presPill([
    { icon: '⬆', title: 'غطِّ السبورة كلها', act: () => { PRES.curtainH = 1; presPaintCurtain(); } },
    { icon: '⬇', title: 'اكشف السبورة', act: () => { PRES.curtainH = 0; presPaintCurtain(); } },
    { icon: '▤', title: 'نصف السبورة', act: () => { PRES.curtainH = 0.55; presPaintCurtain(); } },
    'sep',
    { icon: '✕', title: 'إغلاق الستارة', act: () => presSet(null) },
  ]);
}
function presPaintCurtain() {
  const c = PRES.curtainEl;
  if (!c) return;
  c.style.height = (PRES.curtainH * 100) + '%';
  c.classList.toggle('empty', PRES.curtainH <= 0.001);
}

/* ---------------- spotlight ---------------- */
function presSpot(on) {
  const stage = presStage();
  if (!stage) return;
  if (!on) { if (PRES.spotEl) { PRES.spotEl.remove(); PRES.spotEl = null; } return; }
  if (!PRES.spotEl) {
    const s = presEl('div', 'pres-spot');
    PRES.layer.append(s);
    PRES.spotEl = s;
    let drag = false;
    const setFrom = (e) => {
      const r = stage.getBoundingClientRect();
      PRES.spot.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      PRES.spot.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      presPaintSpot();
    };
    s.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = true; try { s.setPointerCapture(e.pointerId); } catch (err) { } setFrom(e); });
    s.addEventListener('pointermove', (e) => { if (drag) setFrom(e); });
    s.addEventListener('pointerup', () => { drag = false; });
    s.addEventListener('pointercancel', () => { drag = false; });
  }
  presPaintSpot();
  presPill([
    { icon: '−', title: 'أصغر', act: () => { PRES.spot.r = Math.max(0.07, PRES.spot.r - 0.03); presPaintSpot(); } },
    { icon: '+', title: 'أكبر', act: () => { PRES.spot.r = Math.min(0.5, PRES.spot.r + 0.03); presPaintSpot(); } },
    'sep',
    { icon: '✕', title: 'إغلاق الكشّاف', act: () => presSet(null) },
  ]);
}
function presPaintSpot() {
  const s = PRES.spotEl;
  if (!s) return;
  const { w, h } = presSize();
  const cx = PRES.spot.x * w, cy = PRES.spot.y * h, R = PRES.spot.r * Math.max(w, h);
  s.style.background = 'rgba(6,14,22,.88)';
  s.style.webkitMaskImage = 'radial-gradient(circle ' + R + 'px at ' + cx + 'px ' + cy + 'px, transparent 0, transparent ' + (R * 0.8) + 'px, #000 ' + (R * 1.02) + 'px)';
  s.style.maskImage = s.style.webkitMaskImage;
}

/* ---------------- magnifier ---------------- */
function presLens(on) {
  const stage = presStage();
  if (!stage) return;
  if (!on) {
    if (PRES.lensEl) { PRES.lensEl.remove(); PRES.lensEl = null; }
    PRES.lensCanvas = null;
    return;
  }
  if (!PRES.lensEl) {
    const box = presEl('div', 'pres-lens');
    const cv = document.createElement('canvas');
    cv.className = 'pres-lenscv';
    box.append(cv);
    PRES.layer.append(box);
    PRES.lensEl = box; PRES.lensCanvas = cv;
    let drag = false;
    const setFrom = (e) => {
      const r = stage.getBoundingClientRect();
      PRES.lens.x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      PRES.lens.y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      presPaintLens();
    };
    box.addEventListener('pointerdown', (e) => { e.preventDefault(); drag = true; try { box.setPointerCapture(e.pointerId); } catch (err) { } setFrom(e); });
    box.addEventListener('pointermove', (e) => { if (drag) setFrom(e); });
    box.addEventListener('pointerup', () => { drag = false; });
    box.addEventListener('pointercancel', () => { drag = false; });
  }
  presPaintLens();
  if (PRES.lensTimer) clearInterval(PRES.lensTimer);
  PRES.lensTimer = setInterval(() => { if (PRES.mode === 'lens') presPaintLens(); else clearInterval(PRES.lensTimer); }, 140);
  presPill([
    { icon: '−', title: 'تكبير أقل', act: () => { PRES.lens.zoom = Math.max(1.4, PRES.lens.zoom - 0.4); presPaintLens(); } },
    { icon: '+', title: 'تكبير أكثر', act: () => { PRES.lens.zoom = Math.min(4, PRES.lens.zoom + 0.4); presPaintLens(); } },
    'sep',
    { icon: '✕', title: 'إغلاق العدسة', act: () => presSet(null) },
  ]);
}
function presPaintLens() {
  const box = PRES.lensEl, cv = PRES.lensCanvas;
  if (!box || !cv) return;
  const stage = presStage();
  const { w, h } = presSize();
  const D = Math.round(Math.min(230, Math.max(150, Math.min(w, h) * 0.42)));
  box.style.width = D + 'px'; box.style.height = D + 'px';
  box.style.left = (PRES.lens.x * w - D / 2) + 'px';
  box.style.top = (PRES.lens.y * h - D / 2) + 'px';
  const dpr = window.devicePixelRatio || 1;
  if (cv.width !== Math.round(D * dpr)) { cv.width = Math.round(D * dpr); cv.height = Math.round(D * dpr); }
  const ctx = cv.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, cv.width, cv.height);
  const z = PRES.lens.zoom;
  // the part of the board the lens shows, in board (CSS) pixels
  const srcW = D / z, srcH = D / z;
  const srcX = PRES.lens.x * w - srcW / 2, srcY = PRES.lens.y * h - srcH / 2;
  ctx.save();
  ctx.beginPath(); ctx.arc(cv.width / 2, cv.height / 2, cv.width / 2, 0, 7); ctx.clip();
  ctx.fillStyle = (window.BOARD_BG && BD.bg) ? (BOARD_BG[BD.bg] || '#fff') : '#fff';
  ctx.fillRect(0, 0, cv.width, cv.height);
  const drawCv = (source) => {
    if (!source) return;
    try {
      ctx.drawImage(source, srcX * dpr, srcY * dpr, srcW * dpr, srcH * dpr, 0, 0, cv.width, cv.height);
    } catch (e) { }
  };
  drawCv(BD.bgCv);
  drawCv(BD.inkCv);
  ctx.restore();
}

/* ---------------- mode switching ---------------- */
function presSet(mode) {
  if (mode === PRES.mode) mode = null;
  PRES.mode = mode;
  if (!mode) {
    presCurtain(false); presSpot(false); presLens(false);
    presClearPill();
    if (PRES.layer) PRES.layer.hidden = true;
  } else {
    presLayer();
    PRES.layer.hidden = false;
    presCurtain(mode === 'curtain');
    presSpot(mode === 'spot');
    presLens(mode === 'lens');
  }
  presSyncButtons();
  if (window.LIVE && LIVE.on && typeof liveBaseSoon === 'function') liveBaseSoon(200);
}

/* ---------------- toolbar buttons ---------------- */
function presSyncButtons() {
  document.querySelectorAll('[data-pres]').forEach(b => {
    const on = b.dataset.pres === PRES.mode;
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const open = document.querySelector('.pres-open');
  if (open) open.textContent = PRES.mode === 'curtain' ? '🎭 ستارة' : PRES.mode === 'spot' ? '🔦 كشّاف' : PRES.mode === 'lens' ? '🔍 عدسة' : '🎭 عرض';
}

function presInstall() {
  const row = document.querySelector('#boardView .padbar.col .padrow:nth-child(2)');
  if (!row || document.querySelector('[data-pres]')) return;
  const btn = presEl('button', 'ptool pres-tool pres-open', '🎭 عرض');
  btn.type = 'button';
  btn.dataset.pres = 'menu';
  btn.title = 'أدوات العرض · Presentation tools';
  const pop = presEl('div', 'pres-pop');
  pop.hidden = true;
  const items = [
    ['curtain', '🎭', 'ستارة', 'Curtain · غطِّ السبورة واكشفها بالتدريج'],
    ['spot', '🔦', 'كشّاف', 'Spotlight · ضوء على موضع واحد'],
    ['lens', '🔍', 'عدسة', 'Magnifier · عدسة مكبّرة تتحرك على السبورة'],
  ];
  items.forEach(([mode, icon, ar, en]) => {
    const it = presEl('button', 'pres-item');
    it.type = 'button';
    it.dataset.pres = mode;
    it.append(presEl('span', 'pres-ic', icon));
    const tx = presEl('span', 'pres-tx');
    tx.append(presEl('b', '', ar), presEl('small', '', en));
    it.append(tx);
    it.addEventListener('click', (e) => { e.stopPropagation(); pop.hidden = true; presSet(mode); });
    pop.append(it);
  });
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    pop.hidden = !pop.hidden;
    if (!pop.hidden) presPlacePop(btn, pop);
  });
  document.addEventListener('pointerdown', (e) => {
    if (!pop.hidden && !pop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) pop.hidden = true;
  }, true);
  row.insertBefore(btn, row.firstChild);
  row.insertBefore(presEl('span', 'sep'), row.firstChild);
  document.getElementById('boardView').append(pop);
  PRES.pop = pop;
}

function presPlacePop(btn, pop) {
  const host = document.getElementById('boardView');
  if (!host) return;
  const hb = host.getBoundingClientRect(), bb = btn.getBoundingClientRect();
  pop.style.top = Math.round(bb.bottom - hb.top + 6) + 'px';
  pop.style.left = Math.round(Math.min(bb.left - hb.left, hb.width - pop.offsetWidth - 10)) + 'px';
}

/* keep the tools in place when the board is rebuilt */
(function () {
  const boot = () => {
    presInstall();
    const host = document.getElementById('boardView');
    if (host && window.MutationObserver) {
      new MutationObserver(() => { if (!document.querySelector('[data-pres]')) presInstall(); })
        .observe(host, { childList: true, subtree: true });
    }
    window.addEventListener('resize', () => {
      if (PRES.mode === 'spot') presPaintSpot();
      if (PRES.mode === 'lens') presPaintLens();
      if (PRES.mode === 'curtain') presPaintCurtain();
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1200);
})();

/* ---------------- keep the student's mirror in step ---------------- */
/* the curtain and the spotlight are part of what the class should see, so they are
   painted onto the picture that the live lesson sends */
(function () {
  function wrap() {
    const orig = window.liveCapture;
    if (typeof orig !== 'function' || orig.__presWrapped) return;
    const wrapped = async function () {
      const frame = await orig.apply(this, arguments);
      if (!frame || !PRES.mode || PRES.mode === 'lens') return frame;
      try {
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = frame.d; });
        const cv = document.createElement('canvas');
        cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const W = cv.width, H = cv.height;
        if (PRES.mode === 'curtain' && PRES.curtainH > 0) {
          const hh = H * PRES.curtainH;
          const g = ctx.createLinearGradient(0, 0, 0, hh);
          g.addColorStop(0, '#16394f'); g.addColorStop(0.72, '#12304a'); g.addColorStop(1, '#0d2337');
          ctx.fillStyle = g; ctx.fillRect(0, 0, W, hh);
          ctx.fillStyle = '#c9a44a'; ctx.fillRect(0, hh - Math.max(2, H * 0.006), W, Math.max(2, H * 0.006));
        } else if (PRES.mode === 'spot') {
          const cx = PRES.spot.x * W, cy = PRES.spot.y * H, R = PRES.spot.r * Math.max(W, H);
          const rg = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R);
          rg.addColorStop(0, 'rgba(6,14,22,0)'); rg.addColorStop(1, 'rgba(6,14,22,0.88)');
          ctx.fillStyle = 'rgba(6,14,22,0.88)';
          ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.arc(cx, cy, R, 0, 7, true); ctx.fill();
          ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fill();
        }
        frame.d = cv.toDataURL('image/jpeg', 0.6);
      } catch (e) { }
      return frame;
    };
    wrapped.__presWrapped = 1;
    window.liveCapture = wrapped;
  }
  setTimeout(wrap, 900);
  setTimeout(wrap, 2500);
})();

window.PRES = PRES;

/* ---------------- styles (injected) ---------------- */
(function () {
  if (document.getElementById('presCSS')) return;
  const css = document.createElement('style');
  css.id = 'presCSS';
  css.textContent = `
.pres-layer{position:absolute;inset:0;z-index:6;pointer-events:auto;overflow:hidden}
.pres-layer[hidden]{display:none}
.pres-curtain{position:absolute;left:0;right:0;top:0;border-radius:0 0 20px 20px;
  background-image:repeating-linear-gradient(90deg,rgba(255,255,255,.045) 0 2px,transparent 2px 6px),
    linear-gradient(180deg,#173d55,#12304a 70%,#0d2337);
  box-shadow:0 12px 34px #00000066;transition:height .22s cubic-bezier(.2,.8,.2,1);
  touch-action:none;cursor:ns-resize}
.pres-curtain.dragging{transition:none}
.pres-curtain.empty{box-shadow:none}
.pres-hem{position:absolute;left:0;right:0;bottom:0;height:9px;
  background:linear-gradient(180deg,#d8b45c,#9a7c2e);box-shadow:0 -2px 10px #00000055}
.pres-grip{position:absolute;left:50%;transform:translateX(-50%);bottom:-19px;display:flex;align-items:center;gap:7px;
  background:#12304af2;color:#f0e3bd;border:1px solid #c9a44a66;border-radius:999px;padding:5px 12px;
  font-size:11px;white-space:nowrap;box-shadow:0 6px 18px #00000055;cursor:ns-resize}
.pres-gripbar{width:16px;height:2px;background:#c9a44a;border-radius:2px;opacity:.8}
.pres-spot{position:absolute;inset:0;cursor:crosshair;touch-action:none}
.pres-lens{position:absolute;border-radius:50%;overflow:hidden;cursor:grab;touch-action:none;background:#fff;
  box-shadow:0 0 0 3px #c9a44a,0 0 0 7px #ffffff26,0 14px 30px #00000066}
.pres-lenscv{width:100%;height:100%;display:block}
.pres-pill{position:absolute;left:50%;transform:translateX(-50%);bottom:16px;z-index:9;display:flex;align-items:center;gap:7px;
  background:#12304aeb;border:1px solid #ffffff1f;padding:7px 9px;border-radius:999px;
  box-shadow:0 10px 26px #00000059;backdrop-filter:blur(6px);direction:ltr}
.pres-pbtn{width:40px;height:40px;border-radius:50%;border:0;background:#ffffff1f;color:#fff;font-size:17px;
  line-height:1;display:flex;align-items:center;justify-content:center;transition:background .15s,transform .1s}
.pres-pbtn:hover{background:#ffffff33}
.pres-pbtn:active{transform:scale(.94)}
.pres-pbtn.on{background:#1fa6d8}
.pres-psep{width:1px;height:24px;background:#ffffff33;margin:0 2px}
.pres-phint{color:#cfe3f5;font-size:11.5px;padding:0 6px;white-space:nowrap;direction:rtl}
.ptool.pres-tool.on{background:#1fa6d8;border-color:#1fa6d8;color:#fff}
.pres-pop{position:absolute;z-index:12;background:#fff;border:1px solid #dcd7c9;border-radius:14px;
  box-shadow:0 14px 34px #0000003d;padding:6px;min-width:238px;direction:rtl}
.pres-pop[hidden]{display:none}
.pres-item{display:flex;align-items:center;gap:10px;width:100%;background:none;border:0;border-radius:10px;
  padding:9px 10px;text-align:right}
.pres-item:hover,.pres-item:active{background:#e8f5fb}
.pres-ic{font-size:20px;width:26px;text-align:center;flex:0 0 auto}
.pres-tx{display:flex;flex-direction:column;line-height:1.25;min-width:0}
.pres-tx b{font-size:14px;color:#12304a}
.pres-tx small{font-size:11px;color:#6b7780}
@media (max-width:800px){.pres-pill{bottom:10px;padding:5px 7px;gap:5px}.pres-pbtn{width:38px;height:38px;font-size:16px}
  .pres-grip{font-size:10px;padding:4px 9px;bottom:-17px}}
@media (max-width:520px){.pres-griptxt{display:none}.pres-phint{display:none}}
`;
  document.head.append(css);
})();
