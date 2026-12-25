'use strict';
/* Tabarak whiteboard — magnetic Arabic letters and grading stamps.
   Both drop a picture onto the board as a normal board object, so moving, resizing,
   deleting, undo and the live-lesson mirror all work exactly as they do today. */

const MAG = { tray: null, stampPop: null, n: 0 };

const MAG_LETTERS = [
  'ا', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د', 'ذ', 'ر', 'ز', 'س', 'ش', 'ص', 'ض', 'ط',
  'ظ', 'ع', 'غ', 'ف', 'ق', 'ك', 'ل', 'م', 'ن', 'ه', 'و', 'ي', 'ء', 'أ', 'إ', 'آ',
  'ؤ', 'ئ', 'ة', 'ى', 'لا',
];
const MAG_HARAKAT = ['َ', 'ُ', 'ِ', 'ّ', 'ْ', 'ً', 'ٌ', 'ٍ'];

const MAG_STAMPS = [
  { key: 'sah', word: 'صح', color: '#1b8a3a', sound: 'correct' },
  { key: 'khata', word: 'خطأ', color: '#d62828', sound: 'wrong' },
  { key: 'mumtaz', word: 'ممتاز', color: '#c9a44a', sound: 'fanfare' },
  { key: 'ahsant', word: 'أحسنت', color: '#1565c0', sound: 'applause' },
];

function magEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}

/* draw one glyph onto a transparent square and return it as a picture */
function magGlyphPNG(ch, color) {
  const dpr = 2, S = 96;
  const cv = document.createElement('canvas');
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const isMark = MAG_HARAKAT.indexOf(ch) >= 0;
  ctx.fillStyle = color || '#12304a';
  if (isMark) {
    /* a lone haraka sits on a faint dotted circle so it can be seen and placed */
    ctx.strokeStyle = '#12304a22'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(S / 2, S / 2 + 6, S * 0.3, 0, 7); ctx.stroke();
    ctx.font = '64px "Amiri Quran","Amiri",serif';
    ctx.fillText(ch, S / 2, S / 2 - 6);
  } else {
    ctx.font = (ch === 'لا' ? 62 : 68) + 'px "Amiri Quran","Amiri",serif';
    ctx.fillText(ch, S / 2, S / 2 + 4);
  }
  return cv.toDataURL('image/png');
}

/* a rubber-stamp look: tilted ring with the word inside */
function magStampPNG(st) {
  const dpr = 2, S = 120;
  const cv = document.createElement('canvas');
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);
  ctx.rotate(-8 * Math.PI / 180);
  ctx.globalAlpha = 0.92;
  ctx.strokeStyle = st.color; ctx.fillStyle = st.color;
  ctx.lineWidth = 5;
  const R = S * 0.42;
  ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, R - 7, 0, 7); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const word = st.word;
  ctx.font = (word.length > 4 ? 26 : 30) + 'px "Amiri","Segoe UI",serif';
  ctx.fillText(word, 0, 2);
  return cv.toDataURL('image/png');
}

function magPlace(dataURL, size) {
  if (typeof addObject !== 'function' || typeof BD === 'undefined' || !BD.stage) return;
  const r = BD.stage.getBoundingClientRect();
  const v = BD.view;
  const cx = v.x + (r.width / 2) / v.z, cy = v.y + (r.height / 2) / v.z;
  const step = size * 0.72;
  const i = MAG.n % 5, j = Math.floor(MAG.n / 5) % 3;
  MAG.n++;
  const x = cx + step * 2 - i * step;   /* Arabic reads right to left: first letter on the right */
  const y = cy - size / 2 + j * step * 0.5;
  addObject({ kind: 'image', dataURL, ratio: 1, x, y, w: size, mag: 1 });
}

/* letters and stamps are board pictures, but they must not look like photo cards:
   no title bar, no border, drag them by the letter itself, small ✕ to remove */
function magDecorate() {
  if (typeof pg !== 'function' || typeof BD === 'undefined' || !BD.objLayer) return;
  pg().objects.filter(o => o && o.mag).forEach(o => {
    const card = BD.objLayer.querySelector('[data-oid="' + o.id + '"]');
    if (!card || card.dataset.magDone) return;
    card.dataset.magDone = '1';
    card.classList.add('mag-obj');
    const bar = card.querySelector('.bobjbar'); if (bar) bar.remove();
    const rz = card.querySelector('.bobjrz'); if (rz) rz.remove();
    const del = magEl('button', 'mag-del', '✕');
    del.type = 'button';
    del.title = 'حذف';
    del.addEventListener('pointerdown', (e) => e.stopPropagation());
    del.addEventListener('click', (e) => { e.stopPropagation(); if (typeof delObject === 'function') delObject(o); });
    card.append(del);
    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.mag-del')) return;
      e.preventDefault(); e.stopPropagation();
      try { card.setPointerCapture(e.pointerId); } catch (err) { }
      const start = toWorld(e), ox = o.x, oy = o.y;
      const mv = (ev) => {
        const p = toWorld(ev);
        o.x = ox + p[0] - start[0]; o.y = oy + p[1] - start[1];
        card.style.left = o.x + 'px'; card.style.top = o.y + 'px';
      };
      const up = () => {
        card.removeEventListener('pointermove', mv);
        card.removeEventListener('pointerup', up);
        card.removeEventListener('pointercancel', up);
        if (o.x === ox && o.y === oy) { card.classList.toggle('sel'); return; }
        if (o.x !== ox || o.y !== oy) {
          try { pushHist({ k: 'obj-geo', id: o.id, before: { x: ox, y: oy, w: o.w }, after: { x: o.x, y: o.y, w: o.w } }); } catch (e2) { }
          try { bdSave(); } catch (e2) { }
        }
      };
      card.addEventListener('pointermove', mv);
      card.addEventListener('pointerup', up);
      card.addEventListener('pointercancel', up);
    });
  });
}

(function () {
  function wrapRender() {
    if (typeof window.renderObjects !== 'function' || window.renderObjects.__magWrapped) return;
    const orig = window.renderObjects;
    const wrapped = function () { const out = orig.apply(this, arguments); try { magDecorate(); } catch (e) { } return out; };
    wrapped.__magWrapped = 1;
    window.renderObjects = wrapped;
  }
  setTimeout(wrapRender, 400);
  setTimeout(wrapRender, 1600);
})();

/* ---------------- the letters tray ---------------- */
function magTray() {
  if (MAG.tray) { MAG.tray.remove(); MAG.tray = null; return; }
  const host = document.getElementById('boardView');
  if (!host) return;
  const sheet = magEl('div', 'mag-sheet');
  const head = magEl('div', 'mag-head');
  head.append(magEl('b', '', 'حروف مغناطيسية · Magnetic letters'));
  const close = magEl('button', 'mag-x', '✕');
  close.type = 'button';
  close.title = 'إغلاق';
  close.addEventListener('click', () => { sheet.remove(); MAG.tray = null; });
  head.append(close);

  const marks = magEl('div', 'mag-row mag-marks');
  MAG_HARAKAT.forEach(ch => {
    const b = magEl('button', 'mag-mag mag-mark', '\u25CC' + ch);
    b.type = 'button';
    b.title = 'حركة';
    b.addEventListener('click', () => magPlace(magGlyphPNG(ch), 46));
    marks.append(b);
  });

  const grid = magEl('div', 'mag-grid');
  MAG_LETTERS.forEach(ch => {
    const b = magEl('button', 'mag-mag', ch);
    b.type = 'button';
    b.addEventListener('click', () => magPlace(magGlyphPNG(ch), 88));
    grid.append(b);
  });

  sheet.append(head, marks, grid);
  host.append(sheet);
  MAG.tray = sheet;
  requestAnimationFrame(() => sheet.classList.add('in'));
}

/* ---------------- the stamps ---------------- */
function magStamps() {
  if (MAG.stampPop) { MAG.stampPop.remove(); MAG.stampPop = null; return; }
  const btn = document.querySelector('[data-mag=stamp]');
  const host = document.getElementById('boardView');
  if (!host) return;
  const pop = magEl('div', 'mag-stamps');
  MAG_STAMPS.forEach(st => {
    const b = magEl('button', 'mag-stamp');
    b.type = 'button';
    b.title = st.word;
    const img = document.createElement('img');
    img.src = magStampPNG(st);
    img.alt = st.word;
    b.append(img);
    b.addEventListener('click', () => {
      magPlace(img.src, 128);
      try {
        if (typeof SFX !== 'undefined' && SFX[st.sound]) SFX[st.sound]();
      } catch (e) { }
    });
    pop.append(b);
  });
  host.append(pop);
  MAG.stampPop = pop;
  if (btn) {
    const hb = host.getBoundingClientRect(), bb = btn.getBoundingClientRect();
    pop.style.top = Math.round(bb.bottom - hb.top + 6) + 'px';
    pop.style.left = Math.round(Math.min(Math.max(8, bb.left - hb.left), hb.width - pop.offsetWidth - 8)) + 'px';
  }
  const off = (e) => {
    if (MAG.stampPop && !MAG.stampPop.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
      MAG.stampPop.remove(); MAG.stampPop = null;
      document.removeEventListener('pointerdown', off, true);
    }
  };
  document.addEventListener('pointerdown', off, true);
}

/* ---------------- toolbar ---------------- */
function magInstall() {
  const row = document.querySelector('#boardView .padbar.col .padrow:nth-child(2)');
  if (!row || document.querySelector('[data-mag]')) return;
  const mk = (id, icon, label, title, fn) => {
    const b = magEl('button', 'ptool mag-tool', icon + ' ' + label);
    b.type = 'button';
    b.dataset.mag = id;
    b.title = title;
    b.addEventListener('click', fn);
    return b;
  };
  const letters = mk('letters', '🔤', 'حروف', 'حروف مغناطيسية · Magnetic letters', () => magTray());
  const stamps = mk('stamp', '✓', 'أختام', 'أختام التصحيح · Grading stamps', () => magStamps());
  const anchor = row.firstChild;
  row.insertBefore(stamps, anchor);
  row.insertBefore(letters, anchor);
}

(function () {
  const boot = () => {
    magInstall();
    const host = document.getElementById('boardView');
    if (host && window.MutationObserver) {
      new MutationObserver(() => { if (!document.querySelector('[data-mag]')) magInstall(); })
        .observe(host, { childList: true, subtree: true });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1300);
})();

/* ---------------- styles ---------------- */
(function () {
  if (document.getElementById('magCSS')) return;
  const css = document.createElement('style');
  css.id = 'magCSS';
  css.textContent = `
.mag-sheet{position:absolute;left:0;right:0;bottom:0;z-index:11;background:#fff;border-top:1px solid #dcd7c9;
  border-radius:16px 16px 0 0;box-shadow:0 -10px 30px #0000002e;padding:8px 10px 12px;
  max-height:46%;overflow:auto;transform:translateY(12px);opacity:0;transition:transform .18s ease,opacity .18s ease}
.mag-sheet.in{transform:none;opacity:1}
.mag-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px 2px 8px}
.mag-head b{font-size:13px;color:#12304a}
.mag-x{border:0;background:#f3f1ea;color:#12304a;border-radius:8px;width:30px;height:30px;font-size:14px}
.mag-row{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.mag-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(42px,1fr));gap:6px}
.mag-mag{display:flex;align-items:center;justify-content:center;min-height:42px;border:1px solid #dcd7c9;
  background:#fdfcf8;border-radius:10px;color:#12304a;font-family:"Amiri Quran","Amiri",serif;font-size:24px;
  line-height:1;padding:2px;transition:transform .08s,background .12s,border-color .12s}
.mag-mag:hover{background:#e8f5fb;border-color:#1fa6d8}
.mag-mag:active{transform:scale(.94)}
.mag-mark{font-size:20px;height:40px;min-height:40px;overflow:hidden;background:#f7f5ef;padding:0}
.mag-obj{border:0!important;background:transparent!important;box-shadow:none!important;overflow:visible!important;border-radius:0!important}
.mag-obj .bobjbody{padding:0}
.mag-obj .bobjbody img{filter:drop-shadow(0 2px 4px rgba(0,0,0,.22))}
.mag-del{position:absolute;top:-8px;left:-8px;width:20px;height:20px;border-radius:50%;border:0;
  background:#d62828;color:#fff;font-size:11px;line-height:1;display:flex;align-items:center;justify-content:center;
  box-shadow:0 2px 6px #00000040;opacity:0;pointer-events:none;transition:opacity .15s;padding:0}
.mag-obj.sel .mag-del,.mag-obj:hover .mag-del{opacity:.92;pointer-events:auto}
.mag-stamps{position:absolute;z-index:12;background:#fff;border:1px solid #dcd7c9;border-radius:14px;
  box-shadow:0 14px 34px #0000003d;padding:8px;display:flex;gap:6px}
.mag-stamp{border:0;background:#fdfcf8;border-radius:10px;padding:4px;width:58px;height:58px;display:flex;
  align-items:center;justify-content:center;transition:transform .08s,background .12s}
.mag-stamp img{width:100%;height:100%;object-fit:contain;display:block}
.mag-stamp:hover{background:#e8f5fb}
.mag-stamp:active{transform:scale(.93)}
@media (max-width:520px){.mag-grid{grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:5px}
  .mag-mag{min-height:40px;font-size:22px}.mag-stamp{width:52px;height:52px}}
`;
  document.head.append(css);
})();

/* keep the «عرض» button lit while one of the presentation tools is open */
(function () {
  function fix() {
    if (typeof presSyncButtons !== 'function' || presSyncButtons.__hlWrapped) return;
    const orig = presSyncButtons;
    const wrapped = function () {
      const out = orig.apply(this, arguments);
      const b = document.querySelector('.pres-open');
      if (b) b.classList.toggle('on', !!(window.PRES && PRES.mode));
      return out;
    };
    wrapped.__hlWrapped = 1;
    presSyncButtons = wrapped;
  }
  setTimeout(fix, 500);
  setTimeout(fix, 1800);
})();
