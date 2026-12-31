'use strict';
/* Tabarak whiteboard — the teaching tools, inside an open book.
   A small tab sits at the top side of the book screen. Tapping it opens a bar over the page
   with strong pens, highlight colours, the letters and harakat, the stamps and the timer.
   Letters, harakat and stamps land on the page itself and are saved with the book.
   Nothing here changes the board or the way the book already works: it is all added on top. */

const BT = { open: null, tab: null, sel: null };

/* pens: real, saturated colours that show on a printed page */
const BT_PENS = [
  { c: '#111111', n: 'أسود', e: 'black' },
  { c: '#0b2f6b', n: 'أزرق غامق', e: 'dark blue' },
  { c: '#1f6fe0', n: 'أزرق', e: 'blue' },
  { c: '#9b0d1f', n: 'أحمر غامق', e: 'dark red' },
  { c: '#e01020', n: 'أحمر', e: 'red' },
  { c: '#0b6b2f', n: 'أخضر غامق', e: 'dark green' },
  { c: '#5b1fa8', n: 'بنفسجي', e: 'purple' },
  { c: '#6b3f1d', n: 'بني', e: 'brown' },
  { c: '#d81b60', n: 'فوسفوري وردي', e: 'neon pink' },
  { c: '#00b8d4', n: 'فوسفوري سماوي', e: 'neon cyan' },
  { c: '#76d000', n: 'فوسفوري أخضر', e: 'neon green' },
  { c: '#ff8f00', n: 'فوسفوري برتقالي', e: 'neon orange' },
];
/* highlights: light enough to read the words under them */
const BT_HL = [
  { c: '#ffe45e', n: 'أصفر', e: 'yellow' },
  { c: '#8de08d', n: 'أخضر', e: 'green' },
  { c: '#ffa6c9', n: 'وردي', e: 'pink' },
  { c: '#8fd3ff', n: 'سماوي', e: 'sky' },
  { c: '#ffd08a', n: 'برتقالي', e: 'orange' },
  { c: '#d0b8ff', n: 'بنفسجي', e: 'violet' },
];

function btEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function btDoc() { return (typeof S !== 'undefined' && S && S.doc && S.doc.kind) ? S.doc : null; }
function btOnPage() {
  const d = btDoc();
  if (!d) return null;
  return d.pages && d.pages[d.cur || 1] ? d.pages[d.cur || 1] : null;
}

/* ---------------- the things he puts on a page ---------------- */
function btMagList() { return (btDoc() && btDoc().ann && btDoc().ann.mag) || []; }

function btPaintMag(n) {
  const d = btDoc();
  if (!d || !d.pages || !d.pages[n]) return;
  const pgEl = d.pages[n].el;
  if (!pgEl) return;
  [...pgEl.querySelectorAll('.bt-magw')].forEach(x => x.remove());
  btMagList().filter(m => m.page === n).forEach(m => {
    const im = btEl('img', 'bt-mag');
    im.src = m.src;
    im.dataset.id = m.id;
    im.style.left = (m.x * 100) + '%';
    im.style.top = (m.y * 100) + '%';
    im.style.width = (m.w * 100) + '%';
    const kill = btEl('button', 'bt-magx', '✕');
    kill.type = 'button';
    kill.addEventListener('click', ev => { ev.stopPropagation(); btDelMag(m.id); });
    const wrap = btEl('div', 'bt-magw');
    wrap.dataset.id = m.id;
    wrap.style.left = (m.x * 100) + '%';
    wrap.style.top = (m.y * 100) + '%';
    wrap.style.width = (m.w * 100) + '%';
    wrap.append(im, kill);
    btDrag(wrap, m, d);
    pgEl.append(wrap);
  });
}

function btDrag(wrap, m, d) {
  let sx = 0, sy = 0, ox = 0, oy = 0, dragging = false;
  const pgEl = d.pages[m.page].el;
  wrap.addEventListener('pointerdown', e => {
    if (e.target.classList.contains('bt-magx')) return;
    dragging = true;
    wrap.setPointerCapture(e.pointerId);
    sx = e.clientX; sy = e.clientY; ox = m.x; oy = m.y;
    wrap.classList.add('drag');
    e.preventDefault();
  });
  wrap.addEventListener('pointermove', e => {
    if (!dragging) return;
    const r = pgEl.getBoundingClientRect();
    m.x = Math.max(-0.1, Math.min(0.95, ox + (e.clientX - sx) / r.width));
    m.y = Math.max(-0.1, Math.min(0.95, oy + (e.clientY - sy) / r.height));
    wrap.style.left = (m.x * 100) + '%';
    wrap.style.top = (m.y * 100) + '%';
  });
  wrap.addEventListener('pointerup', () => {
    if (!dragging) return;
    dragging = false; wrap.classList.remove('drag');
    try { if (typeof saveAnn === 'function') saveAnn(); } catch (e) { }
  });
}

function btAddMag(src, isStamp) {
  const d = btDoc();
  if (!d) return;
  const n = d.cur || 1;
  if (!d.ann) d.ann = {};
  if (!Array.isArray(d.ann.mag)) d.ann.mag = [];
  const P = d.pages[n];
  const w = isStamp ? 0.42 : 0.26;
  /* land in the middle of the page, a little lower each time so two do not hide each other */
  const k = btMagList().filter(m => m.page === n).length;
  const item = { id: 'm' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), page: n, x: 0.5 - w / 2, y: 0.34 + Math.min(0.4, k * 0.05), w, src: String(src) };
  d.ann.mag.push(item);
  try { if (typeof saveAnn === 'function') saveAnn(); } catch (e) { }
  btPaintMag(n);
  btToast('اتحطّت على الصفحة · placed on the page');
}
function btDelMag(id) {
  const d = btDoc();
  if (!d || !d.ann || !d.ann.mag) return;
  const m = d.ann.mag.find(x => x.id === id);
  d.ann.mag = d.ann.mag.filter(x => x.id !== id);
  try { if (typeof saveAnn === 'function') saveAnn(); } catch (e) { }
  if (m) btPaintMag(m.page);
}

function btToast(msg) {
  let t = document.getElementById('btToast');
  if (!t) { t = btEl('div', 'bt-toast'); t.id = 'btToast'; document.body.append(t); }
  t.textContent = msg;
  t.classList.add('in');
  clearTimeout(btToast.t);
  btToast.t = setTimeout(() => t.classList.remove('in'), 1800);
}

/* ---------------- colours ---------------- */
function btSetColour(c, tool) {
  const d = btDoc();
  if (!d) return;
  d.color = c;
  if (tool && typeof setTool === 'function') setTool(tool);
  try { if (typeof saveDocState === 'function') saveDocState(); } catch (e) { }
  document.querySelectorAll('.bt-c').forEach(b => b.classList.toggle('on', b.dataset.c === c));
  /* keep the app's own swatch row in step */
  try {
    document.querySelectorAll('#dbar .sw').forEach(x => {
      const rgb = x.style.background || x.style.backgroundColor || '';
      x.classList.toggle('on', rgb.replace(/\s/g, '') === c || rgb === c);
    });
  } catch (e) { }
}

/* ---------------- the sheet with letters, harakat and stamps ---------------- */
function btSheet(kind) {
  const old = document.querySelector('.bt-sheet');
  if (old) { old.remove(); if (old.dataset.kind === kind) return; }
  const host = document.getElementById('docView');
  if (!host) return;
  const sheet = btEl('div', 'bt-sheet');
  sheet.dataset.kind = kind;
  const head = btEl('div', 'bt-shead');
  head.append(btEl('b', '', kind === 'stamp' ? 'أختام · Stamps' : 'حروف وحركات · Letters and harakat'));
  const x = btEl('button', 'bt-x', '✕');
  x.type = 'button';
  x.addEventListener('click', () => sheet.remove());
  head.append(x);
  sheet.append(head);

  const grid = btEl('div', 'bt-grid');
  if (kind === 'stamp' && typeof MAG_STAMPS !== 'undefined') {
    MAG_STAMPS.forEach(st => {
      const b = btEl('button', 'bt-item');
      b.type = 'button';
      b.title = st.ar + ' · ' + st.en;
      const im = btEl('img');
      im.src = magStampPNG(st);
      b.append(im, btEl('span', '', st.ar));
      b.addEventListener('click', () => { btAddMag(im.src, true); });
      grid.append(b);
    });
  } else {
    if (typeof MAG_HARAKAT !== 'undefined' && typeof MAG_MARK_PNG !== 'undefined') {
      MAG_HARAKAT.forEach(h => {
        if (!MAG_MARK_PNG[h.k]) return;
        const b = btEl('button', 'bt-item bt-item-mark');
        b.type = 'button';
        b.title = h.name;
        const im = btEl('img');
        im.src = MAG_MARK_PNG[h.k];
        b.append(im, btEl('span', '', h.name));
        b.addEventListener('click', () => btAddMag(im.src));
        grid.append(b);
      });
    }
    if (typeof MAG_LETTERS !== 'undefined' && typeof magGlyphPNG === 'function') {
      MAG_LETTERS.forEach(ch => {
        const b = btEl('button', 'bt-item bt-item-letter', ch);
        b.type = 'button';
        b.addEventListener('click', () => btAddMag(magGlyphPNG(ch, '#111111', 160)));
        grid.append(b);
      });
    }
  }
  sheet.append(grid);
  host.append(sheet);
}

/* ---------------- the bar over the book ---------------- */
function btBar() {
  if (BT.open) { BT.open.remove(); BT.open = null; BT.tab.classList.remove('open'); return; }
  const host = document.getElementById('docView');
  if (!host) return;
  const bar = btEl('div', 'bt-bar');
  const dbar = host.querySelector('#dbar');
  bar.style.top = dbar ? Math.max(46, Math.round(dbar.getBoundingClientRect().bottom - host.getBoundingClientRect().top) + 6) + 'px' : '52px';
  const head = btEl('div', 'bt-head');
  head.append(btEl('b', '', '🛠 الأدوات · Tools'));
  const x = btEl('button', 'bt-x', '✕');
  x.type = 'button';
  x.addEventListener('click', btBar);
  head.append(x);
  bar.append(head);

  bar.append(btEl('div', 'bt-lbl', 'أقلام · Pens'));
  const pens = btEl('div', 'bt-colours');
  BT_PENS.forEach(p => {
    const b = btEl('button', 'bt-c');
    b.type = 'button';
    b.dataset.c = p.c;
    b.style.background = p.c;
    b.title = p.n + ' · ' + p.e;
    b.addEventListener('click', () => btSetColour(p.c, 'pen'));
    pens.append(b);
  });
  bar.append(pens);

  bar.append(btEl('div', 'bt-lbl', 'تظليل · Highlight'));
  const hls = btEl('div', 'bt-colours');
  BT_HL.forEach(p => {
    const b = btEl('button', 'bt-c bt-c-hl');
    b.type = 'button';
    b.dataset.c = p.c;
    b.style.background = p.c;
    b.title = p.n + ' · ' + p.e;
    b.addEventListener('click', () => btSetColour(p.c, 'area'));
    hls.append(b);
  });
  bar.append(hls);

  const row = btEl('div', 'bt-row');
  const mk = (label, fn) => { const b = btEl('button', 'bt-act', label); b.type = 'button'; b.addEventListener('click', fn); return b; };
  row.append(
    mk('🔤 حروف', () => btSheet('letters')),
    mk('✓ أختام', () => btSheet('stamp')),
    mk('⏱ مؤقت', () => { if (typeof tmPanel === 'function') tmPanel(); else btToast('المؤقت مش متاح هنا'); })
  );
  bar.append(row);
  host.append(bar);
  BT.open = bar;
  BT.tab.classList.add('open');
  btSetColour((btDoc() && btDoc().color) || BT_PENS[0].c);
}

function btInstallTab() {
  const host = document.getElementById('docView');
  if (!host) return;
  if (!BT.tab) {
    const t = btEl('button', 'bt-tab');
    t.type = 'button';
    t.title = 'أدوات الكتاب · Book tools';
    t.innerHTML = '<span>🛠</span><b>الأدوات</b>';
    t.addEventListener('click', btBar);
    BT.tab = t;
  }
  if (BT.tab.parentNode !== host) host.append(BT.tab);
  const bar = host.querySelector('#dbar');
  const top = bar ? Math.max(46, Math.round(bar.getBoundingClientRect().bottom - host.getBoundingClientRect().top) + 6) : 52;
  BT.tab.style.top = top + 'px';
  if (BT.open) BT.open.style.top = top + 'px';
  if (BT.open && BT.open.parentNode !== host) { BT.open.remove(); BT.open = null; BT.tab.classList.remove('open'); }
}

/* ---------------- keep it alive across page changes ---------------- */
(function () {
  function boot() {
    btInstallTab();
    /* every page render calls paintHl, so ride along with it */
    if (typeof paintHl === 'function' && !paintHl.__btWrapped) {
      const orig = paintHl;
      const wrapped = function (n) {
        const r = orig.apply(this, arguments);
        try { btPaintMag(n); } catch (e) { }
        return r;
      };
      wrapped.__btWrapped = true;
      paintHl = wrapped;
    }
    const doc = document.getElementById('docView');
    if (doc && window.MutationObserver) {
      new MutationObserver(() => { btInstallTab(); }).observe(doc, { childList: true });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1500);
  setTimeout(boot, 3000);
})();

/* ---------------- style ---------------- */
(function () {
  const css = document.createElement('style');
  css.id = 'btCSS';
  css.textContent = `
.bt-tab{position:absolute;top:52px;left:4px;z-index:14;display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:4px;min-width:40px;min-height:74px;
  background:#12304a;color:#fff;border:0;border-radius:12px;padding:8px 7px;font-family:inherit;
  box-shadow:0 4px 14px #00000040;touch-action:manipulation}
.bt-tab span{font-size:19px;line-height:1}
.bt-tab b{font-size:11px;font-weight:800;letter-spacing:.2px;writing-mode:vertical-rl;text-orientation:mixed;
  line-height:1.05;white-space:nowrap}
.bt-tab.open{background:#1fa6d8;box-shadow:0 0 0 3px #1fa6d855}
.bt-bar{position:absolute;top:52px;left:0;right:0;z-index:15;margin:0 8px;background:#fff;border:1px solid #dcd7c9;
  border-radius:14px;box-shadow:0 16px 40px #0000003d;padding:10px;max-height:min(70vh,520px);overflow:auto}
.bt-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 2px 8px}
.bt-head b{font-size:13px;color:#12304a}
.bt-x{border:0;background:#f3f1ea;color:#12304a;border-radius:8px;width:28px;height:28px;font-size:13px}
.bt-lbl{font-size:10.5px;font-weight:800;color:#6b7780;letter-spacing:.3px;margin:6px 2px 6px}
.bt-colours{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}
.bt-c{height:34px;border-radius:10px;border:2px solid #ffffff;box-shadow:0 0 0 1px #dcd7c9;padding:0}
.bt-c.on{box-shadow:0 0 0 3px #1fa6d8}
.bt-c-hl{border-color:#fff}
.bt-row{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:10px}
.bt-act{border:1px solid #dcd7c9;background:#fdfcf8;color:#12304a;border-radius:10px;padding:10px 4px;font-size:12px;font-weight:800}
.bt-act:hover{background:#e8f5fb;border-color:#1fa6d8}
.bt-sheet{position:absolute;left:8px;right:8px;bottom:8px;z-index:16;background:#fff;border:1px solid #dcd7c9;
  border-radius:14px;box-shadow:0 -10px 30px #0000003d;padding:8px;max-height:52vh;overflow:auto}
.bt-shead{display:flex;align-items:center;justify-content:space-between;margin:0 2px 8px}
.bt-shead b{font-size:12px;color:#12304a}
.bt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(54px,1fr));gap:6px}
.bt-item{border:1px solid #dcd7c9;background:#fdfcf8;border-radius:10px;padding:4px 2px;display:flex;
  flex-direction:column;align-items:center;gap:2px;font-family:"Amiri Quran","Amiri",serif;font-size:20px;color:#12304a}
.bt-item img{width:38px;height:38px;object-fit:contain}
.bt-item span{font-family:"Segoe UI",Tahoma,sans-serif;font-size:8.5px;font-weight:700;color:#41525c;white-space:nowrap}
.bt-item-letter{padding:8px 2px}
.bt-magw{position:absolute;z-index:6;touch-action:none;cursor:grab}
.bt-magw.drag{cursor:grabbing;opacity:.9}
.bt-magw img{width:100%;display:block;pointer-events:none}
.bt-magx{position:absolute;top:-10px;left:-10px;width:20px;height:20px;border-radius:50%;border:0;background:#d62828;
  color:#fff;font-size:11px;line-height:1;padding:0;opacity:0;transition:opacity .15s}
.bt-magw:hover .bt-magx,.bt-magw:active .bt-magx{opacity:1}
.bt-toast{position:fixed;left:50%;bottom:80px;transform:translateX(-50%) translateY(12px);background:#12304a;color:#fff;
  font-size:12px;font-weight:700;padding:8px 14px;border-radius:999px;opacity:0;pointer-events:none;transition:all .18s;z-index:99}
.bt-toast.in{opacity:.95;transform:translateX(-50%)}
@media (max-width:520px){.bt-colours{grid-template-columns:repeat(6,1fr);gap:5px}.bt-c{height:30px}
  .bt-grid{grid-template-columns:repeat(auto-fill,minmax(50px,1fr))}}
`;
  document.head.append(css);
})();
