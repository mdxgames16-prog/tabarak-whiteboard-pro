'use strict';
/* Tabarak Academy Whiteboard — board engine v2 (zoom, pan, patterns, shapes, cards) */

const BOARD_BG = { white: '#ffffff', black: '#15181c', green: '#1f4d3a', blue: '#1d3557', cream: '#f7f1dc' };
const BG_LABELS = { white: 'White board', black: 'Black board', green: 'Green chalkboard', blue: 'Blue chalkboard', cream: 'Cream paper' };
const PATTERNS = { plain: 'Plain', grid: 'Grid', lines: 'Lined', dots: 'Dots', graph: 'Graph' };
const INK2 = ['#111111', '#ffffff', '#d62828', '#1565c0', '#1b8a3a', '#f2a900', '#8e44ad', '#ff7ab8'];
const isDarkBg = (bg) => bg === 'black' || bg === 'green' || bg === 'blue';

/* ---------------- low-level drawing ---------------- */
function drawItem(ctx, s) {
  ctx.save();
  if (s.t === 'er') ctx.globalCompositeOperation = 'destination-out';
  if (s.t === 'hl') ctx.globalAlpha = 0.35;
  ctx.strokeStyle = ctx.fillStyle = s.t === 'er' ? '#000' : s.c;
  ctx.lineWidth = s.w; ctx.lineCap = s.t === 'hl' ? 'butt' : 'round'; ctx.lineJoin = 'round';
  if (s.t === 'pen' || s.t === 'hl' || s.t === 'er' || s.t === 'laser') {
    const p = s.p;
    ctx.beginPath();
    if (p.length <= 2) { ctx.arc(p[0], p[1], Math.max(0.5, s.w / 2), 0, 7); ctx.fill(); }
    else {
      ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length - 2; i += 2) { const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2; ctx.quadraticCurveTo(p[i], p[i + 1], mx, my); }
      ctx.lineTo(p[p.length - 2], p[p.length - 1]); ctx.stroke();
    }
  } else if (s.t === 'line' || s.t === 'arrow') {
    ctx.beginPath(); ctx.moveTo(s.x1, s.y1); ctx.lineTo(s.x2, s.y2); ctx.stroke();
    if (s.t === 'arrow') {
      const a = Math.atan2(s.y2 - s.y1, s.x2 - s.x1), L = Math.max(10, s.w * 3);
      ctx.beginPath(); ctx.moveTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - L * Math.cos(a - 0.45), s.y2 - L * Math.sin(a - 0.45));
      ctx.moveTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - L * Math.cos(a + 0.45), s.y2 - L * Math.sin(a + 0.45));
      ctx.stroke();
    }
  } else if (s.t === 'rect') {
    ctx.strokeRect(Math.min(s.x1, s.x2), Math.min(s.y1, s.y2), Math.abs(s.x2 - s.x1), Math.abs(s.y2 - s.y1));
  } else if (s.t === 'ellipse') {
    ctx.beginPath(); ctx.ellipse((s.x1 + s.x2) / 2, (s.y1 + s.y2) / 2, Math.abs(s.x2 - s.x1) / 2, Math.abs(s.y2 - s.y1) / 2, 0, 0, 7); ctx.stroke();
  } else if (s.t === 'tri') {
    ctx.beginPath(); ctx.moveTo((s.x1 + s.x2) / 2, Math.min(s.y1, s.y2)); ctx.lineTo(s.x2, s.y2); ctx.lineTo(s.x1, s.y2); ctx.closePath(); ctx.stroke();
  } else if (s.t === 'sticker') {
    ctx.globalAlpha = 1;
    ctx.font = (s.size || 44) + 'px "Segoe UI Emoji","Noto Color Emoji",serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.e, s.x, s.y);
  } else if (s.t === 'text') {
    ctx.globalAlpha = 1;
    ctx.font = (s.size || 28) + 'px "Segoe UI","Amiri",Tahoma,sans-serif';
    ctx.textBaseline = 'top';
    const lines = String(s.text).split('\n');
    lines.forEach((ln, i) => ctx.fillText(ln, s.x, s.y + i * (s.size || 28) * 1.3));
  }
  ctx.restore();
}

function drawPatternOn(ctx, W, H, view, bg, pattern) {
  if (!pattern || pattern === 'plain') return;
  const dark = isDarkBg(bg);
  const minor = dark ? 'rgba(255,255,255,0.13)' : 'rgba(18,48,74,0.12)';
  const major = dark ? 'rgba(255,255,255,0.28)' : 'rgba(18,48,74,0.30)';
  const x0 = view.x, y0 = view.y, x1 = view.x + W / view.z, y1 = view.y + H / view.z;
  const lines = (step, style, lw, vertical, horizontal) => {
    ctx.strokeStyle = style; ctx.lineWidth = lw / view.z; ctx.beginPath();
    if (vertical) for (let x = Math.floor(x0 / step) * step; x <= x1; x += step) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
    if (horizontal) for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
    ctx.stroke();
  };
  if (pattern === 'grid') lines(40, minor, 1, true, true);
  else if (pattern === 'lines') lines(44, minor, 1, false, true);
  else if (pattern === 'graph') { lines(20, minor, 1, true, true); lines(100, major, 1.4, true, true); }
  else if (pattern === 'dots') {
    ctx.fillStyle = minor; const step = 36;
    for (let x = Math.floor(x0 / step) * step; x <= x1; x += step)
      for (let y = Math.floor(y0 / step) * step; y <= y1; y += step) { ctx.beginPath(); ctx.arc(x, y, 1.6 / view.z, 0, 7); ctx.fill(); }
  }
}

/* ---------------- board state ---------------- */
const BD = {
  pages: [{ strokes: [], objects: [] }], i: 0,
  bg: 'white', pattern: 'plain',
  view: { x: 0, y: 0, z: 1 },
  tool: 'pen', color: '#111111', size: 4,
  hist: [], redo: [],
  inited: false, stage: null, bgCv: null, inkCv: null, objLayer: null,
  cur: null, laser: [], laserRaf: 0, pointers: new Map(), pinch: null,
  imgCache: new Map(),
};
const pg = () => BD.pages[BD.i];
let bdTimer = 0;
function bdSave() {
  clearTimeout(bdTimer);
  bdTimer = setTimeout(() => DB.set('board2', { pages: BD.pages, i: BD.i, bg: BD.bg, pattern: BD.pattern, view: BD.view }), 500);
}

/* ---------------- canvas rendering ---------------- */
function fitCanvases() {
  if (!BD.stage) return;
  const r = BD.stage.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
  [BD.bgCv, BD.inkCv].forEach(cv => {
    cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    cv.style.width = r.width + 'px'; cv.style.height = r.height + 'px';
  });
  renderBg(); renderInk(); placeLayer();
}
function worldTransform(ctx, cv) {
  const dpr = (window.devicePixelRatio || 1), z = BD.view.z;
  ctx.setTransform(dpr * z, 0, 0, dpr * z, -BD.view.x * dpr * z, -BD.view.y * dpr * z);
}
function renderBg() {
  const cv = BD.bgCv; if (!cv) return; const ctx = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = BOARD_BG[BD.bg]; ctx.fillRect(0, 0, cv.width, cv.height);
  worldTransform(ctx, cv);
  drawPatternOn(ctx, cv.width / dpr, cv.height / dpr, BD.view, BD.bg, BD.pattern);
}
function renderInk() {
  const cv = BD.inkCv; if (!cv) return; const ctx = cv.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  worldTransform(ctx, cv);
  pg().strokes.forEach(s => drawItem(ctx, s));
  if (BD.cur) drawItem(ctx, BD.cur);
  const now = performance.now();
  BD.laser.forEach(l => {
    const a = 1 - (now - l.t0) / 1400; if (a <= 0) return;
    ctx.save(); ctx.globalAlpha = a * 0.9; ctx.shadowColor = l.c; ctx.shadowBlur = 12;
    drawItem(ctx, l); ctx.restore();
  });
}
let inkRaf = 0;
const schedInk = () => { if (!inkRaf) inkRaf = requestAnimationFrame(() => { inkRaf = 0; renderInk(); }); };
function viewChanged() { renderBg(); renderInk(); placeLayer(); }
function placeLayer() {
  if (!BD.objLayer) return; const v = BD.view;
  BD.objLayer.style.transform = `translate(${-v.x * v.z}px, ${-v.y * v.z}px) scale(${v.z})`;
}
const toWorld = (e) => {
  const r = BD.inkCv.getBoundingClientRect();
  return [BD.view.x + (e.clientX - r.left) / BD.view.z, BD.view.y + (e.clientY - r.top) / BD.view.z];
};
function zoomAt(cx, cy, factor) {
  const r = BD.inkCv.getBoundingClientRect();
  const sx = cx - r.left, sy = cy - r.top, v = BD.view;
  const nz = Math.min(4, Math.max(0.25, v.z * factor)); if (nz === v.z) return;
  v.x = v.x + sx / v.z - sx / nz; v.y = v.y + sy / v.z - sy / nz; v.z = nz;
  viewChanged(); zoomLabel(); bdSave();
}

/* ---------------- objects (cards) ---------------- */
function objEl(o) { return BD.objLayer.querySelector('[data-oid="' + o.id + '"]'); }
function renderObjects() {
  const layer = BD.objLayer; layer.textContent = '';
  pg().objects.forEach(o => {
    const card = el('div', { class: 'bobj', 'data-oid': o.id, style: `left:${o.x}px;top:${o.y}px;width:${o.w}px` });
    const bar = el('div', { class: 'bobjbar' },
      el('span', { class: 'bobjtitle', text: o.kind === 'image' ? 'صورة Image' : o.kind === 'ayah' ? '📖 آية' : o.kind === 'text' ? 'نص Text' : '▶ YouTube' }),
      el('button', { class: 'bobjx', title: 'Remove from board', onclick: () => delObject(o) }, '✕'));
    const body = el('div', { class: 'bobjbody' });
    if (o.kind === 'image') {
      const im = el('img', { src: o.dataURL, draggable: 'false' }); body.append(im);
      im.style.height = 'auto';
    } else if (o.kind === 'ayah') {
      body.append(renderAyahCard(o));
    } else if (o.kind === 'text') {
      const td = el('div', { class: 'bobjtext', dir: 'auto', text: o.text });
      td.style.color = o.c || '#12304a'; td.style.fontSize = (o.size || 28) + 'px';
      body.append(td);
    } else if (o.kind === 'youtube') {
      const h = Math.round(o.w * 9 / 16);
      body.append(el('iframe', { src: 'https://www.youtube-nocookie.com/embed/' + o.vid, width: '100%', height: h + 'px', frameborder: '0', allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture', allowfullscreen: '' }));
    }
    const rz = el('div', { class: 'bobjrz', title: 'Resize' });
    card.append(bar, body, rz); layer.append(card);
    // drag
    bar.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.bobjx')) return;
      e.preventDefault(); e.stopPropagation(); try { bar.setPointerCapture(e.pointerId); } catch (err) { }
      const start = toWorld(e), ox = o.x, oy = o.y;
      const mv = (ev) => { const p = toWorld(ev); o.x = ox + p[0] - start[0]; o.y = oy + p[1] - start[1]; card.style.left = o.x + 'px'; card.style.top = o.y + 'px'; };
      const up = () => {
        bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
        if (o.x !== ox || o.y !== oy) { pushHist({ k: 'obj-geo', id: o.id, before: { x: ox, y: oy, w: o.w, size: o.size || undefined }, after: { x: o.x, y: o.y, w: o.w, size: o.size || undefined } }); bdSave(); }
      };
      bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
    });
    // resize
    rz.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); try { rz.setPointerCapture(e.pointerId); } catch (err) { }
      const start = toWorld(e), ow = o.w, osize = o.size || 0;
      const mv = (ev) => { const p = toWorld(ev); o.w = Math.max(140, ow + p[0] - start[0]); card.style.width = o.w + 'px'; const fr = card.querySelector('iframe'); if (fr) fr.style.height = Math.round(o.w * 9 / 16) + 'px';
        if (o.kind === 'text' && osize) { o.size = Math.max(10, Math.round(osize * o.w / ow)); const td = card.querySelector('.bobjtext'); if (td) td.style.fontSize = o.size + 'px'; } };
      const up = () => {
        rz.removeEventListener('pointermove', mv); rz.removeEventListener('pointerup', up); rz.removeEventListener('pointercancel', up);
        if (o.w !== ow) { pushHist({ k: 'obj-geo', id: o.id, before: { x: o.x, y: o.y, w: ow, size: osize || undefined }, after: { x: o.x, y: o.y, w: o.w, size: o.size || undefined } }); bdSave(); }
      };
      rz.addEventListener('pointermove', mv); rz.addEventListener('pointerup', up); rz.addEventListener('pointercancel', up);
    });
  });
}
function renderAyahCard(o) {
  const row = AYAT[ayahIndex.get(o.s + ':' + o.a)]; const m = META[o.s - 1];
  const box = el('div', { class: 'ayahcard' });
  box.append(el('div', { class: 'ac-ar', text: row[4] + ' ﴿' + o.a + '﴾' }));
  if (o.en) box.append(el('div', { class: 'ac-en', text: row[6] }));
  box.append(el('div', { class: 'ac-ref', text: m[1] + ' · ' + m[2] + ' ' + o.s + ':' + o.a }));
  return box;
}
function addObject(o) {
  o.id = uid(); pg().objects.push(o); pushHist({ k: 'obj-add', page: BD.i, id: o.id }); renderObjects(); bdSave();
}
function delObject(o) {
  const arr = pg().objects, ix = arr.findIndex(x => x.id === o.id); if (ix < 0) return;
  arr.splice(ix, 1); pushHist({ k: 'obj-del', page: BD.i, obj: o, ix }); renderObjects(); bdSave();
}

/* ---------------- history ---------------- */
function pushHist(h) { h.page = h.page === undefined ? BD.i : h.page; BD.hist.push(h); if (BD.hist.length > 200) BD.hist.shift(); BD.redo = []; }
function applyGeo(id, g) { const o = pg().objects.find(x => x.id === id); if (o) { o.x = g.x; o.y = g.y; o.w = g.w; if (g.size) o.size = g.size; } }
function undo() {
  const h = BD.hist.pop(); if (!h) return;
  if (h.page !== BD.i) gotoPage(h.page);
  const P = pg();
  if (h.k === 'add') { const ix = P.strokes.lastIndexOf(h.item); if (ix >= 0) P.strokes.splice(ix, 1); }
  else if (h.k === 'clear') { P.strokes = h.items.slice(); }
  else if (h.k === 'obj-add') { const ix = P.objects.findIndex(x => x.id === h.id); if (ix >= 0) P.objects.splice(ix, 1); renderObjects(); }
  else if (h.k === 'obj-del') { P.objects.splice(Math.min(h.ix, P.objects.length), 0, h.obj); renderObjects(); }
  else if (h.k === 'obj-geo') { applyGeo(h.id, h.before); renderObjects(); }
  BD.redo.push(h); renderInk(); bdSave();
}
function redoOne() {
  const h = BD.redo.pop(); if (!h) return;
  if (h.page !== BD.i) gotoPage(h.page);
  const P = pg();
  if (h.k === 'add') P.strokes.push(h.item);
  else if (h.k === 'clear') P.strokes = [];
  else if (h.k === 'obj-add') { P.objects.push(P.objects.find(x => x.id === h.id) || h.obj || null); P.objects = P.objects.filter(Boolean); renderObjects(); }
  else if (h.k === 'obj-del') { const ix = P.objects.findIndex(x => x.id === h.obj.id); if (ix >= 0) P.objects.splice(ix, 1); renderObjects(); }
  else if (h.k === 'obj-geo') { applyGeo(h.id, h.after); renderObjects(); }
  BD.hist.push(h); renderInk(); bdSave();
}

/* ---------------- pages ---------------- */
let pageLbl = null;
function updPageLbl() { if (pageLbl) pageLbl.textContent = (BD.i + 1) + ' / ' + BD.pages.length; }
function gotoPage(n) {
  BD.i = Math.max(0, Math.min(n, BD.pages.length - 1));
  BD.cur = null; BD.laser = []; renderObjects(); renderInk(); updPageLbl(); bdSave();
}

/* ---------------- pointer input ---------------- */
function onDown(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  BD.pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (BD.pointers.size === 2) {
    // start pinch, cancel current stroke
    if (BD.cur) { BD.cur = null; schedInk(); }
    const ps = [...BD.pointers.values()];
    BD.pinch = { d: Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]), cx: (ps[0][0] + ps[1][0]) / 2, cy: (ps[0][1] + ps[1][1]) / 2, vx: BD.view.x, vy: BD.view.y, z: BD.view.z };
    return;
  }
  e.preventDefault(); try { BD.inkCv.setPointerCapture(e.pointerId); } catch (err) { }
  const [wx, wy] = toWorld(e);
  if (BD.tool === 'pan') { BD.panStart = { cx: e.clientX, cy: e.clientY, vx: BD.view.x, vy: BD.view.y }; return; }
  if (BD.tool === 'text') { startTextInput(wx, wy); return; }
  if (BD.tool === 'sticker') {
    const item = { t: 'sticker', e: BD.sticker || '⭐', x: wx, y: wy, size: 44 };
    pg().strokes.push(item); pushHist({ k: 'add', item }); renderInk(); bdSave(); return;
  }
  const w = BD.tool === 'er' ? BD.size * 3 : BD.tool === 'hl' ? BD.size * 3 : BD.tool === 'laser' ? Math.max(3, BD.size) : BD.size;
  if (BD.tool === 'pen' || BD.tool === 'hl' || BD.tool === 'er') {
    BD.cur = { t: BD.tool, c: BD.color, w, p: [wx, wy] };
  } else if (BD.tool === 'laser') {
    BD.cur = { t: 'laser', c: '#ff2d2d', w, p: [wx, wy], t0: performance.now() };
  } else { // shapes
    BD.cur = { t: BD.tool, c: BD.color, w, x1: wx, y1: wy, x2: wx, y2: wy };
  }
  schedInk();
}
function onMove(e) {
  if (BD.pointers.has(e.pointerId)) BD.pointers.set(e.pointerId, [e.clientX, e.clientY]);
  if (BD.pinch && BD.pointers.size >= 2) {
    const ps = [...BD.pointers.values()];
    const d = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
    const cx = (ps[0][0] + ps[1][0]) / 2, cy = (ps[0][1] + ps[1][1]) / 2;
    const nz = Math.min(4, Math.max(0.25, BD.pinch.z * d / BD.pinch.d));
    const r = BD.inkCv.getBoundingClientRect();
    const sx = BD.pinch.cx - r.left, sy = BD.pinch.cy - r.top;
    BD.view.z = nz;
    BD.view.x = BD.pinch.vx + sx / BD.pinch.z - sx / nz;
    BD.view.y = BD.pinch.vy + sy / BD.pinch.z - sy / nz;
    // two-finger pan: follow center drift
    BD.view.x -= (cx - BD.pinch.cx) / nz; BD.view.y -= (cy - BD.pinch.cy) / nz;
    viewChanged(); zoomLabel(); return;
  }
  if (BD.panStart) {
    BD.view.x = BD.panStart.vx - (e.clientX - BD.panStart.cx) / BD.view.z;
    BD.view.y = BD.panStart.vy - (e.clientY - BD.panStart.cy) / BD.view.z;
    viewChanged(); return;
  }
  if (!BD.cur) return;
  e.preventDefault();
  const _ce = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
  const evs = _ce.length ? _ce : [e];
  evs.forEach(x => {
    const [wx, wy] = toWorld(x);
    if (BD.cur.p !== undefined) {
      const n = BD.cur.p.length;
      if (Math.abs(wx - BD.cur.p[n - 2]) + Math.abs(wy - BD.cur.p[n - 1]) > 0.6 / BD.view.z) BD.cur.p.push(wx, wy);
    } else { BD.cur.x2 = wx; BD.cur.y2 = wy; }
  });
  schedInk();
}
function onUp(e) {
  BD.pointers.delete(e.pointerId);
  if (BD.pinch) { if (BD.pointers.size < 2) { BD.pinch = null; bdSave(); } return; }
  if (BD.panStart) { BD.panStart = null; bdSave(); return; }
  if (!BD.cur) return;
  const c = BD.cur; BD.cur = null;
  if (c.t === 'laser') { c.t0 = performance.now(); BD.laser.push(c); laserLoop(); schedInk(); return; }
  if (c.p !== undefined && c.p.length <= 2 && c.t !== 'er') { /* dot, keep */ }
  if (c.x2 !== undefined && Math.abs(c.x2 - c.x1) < 2 && Math.abs(c.y2 - c.y1) < 2) { schedInk(); return; }
  pg().strokes.push(c); pushHist({ k: 'add', item: c }); schedInk(); bdSave();
}
function laserLoop() {
  if (BD.laserRaf) return;
  const tick = () => {
    const now = performance.now();
    BD.laser = BD.laser.filter(l => now - l.t0 < 1400);
    renderInk();
    BD.laserRaf = BD.laser.length ? requestAnimationFrame(tick) : 0;
  };
  BD.laserRaf = requestAnimationFrame(tick);
}

/* ---------------- text tool ---------------- */
function startTextInput(wx, wy) {
  const old = BD.stage.querySelector('.inktext'); if (old) old.remove();
  const ta = el('textarea', { class: 'inktext', rows: 1, placeholder: 'اكتب / type…' });
  const v = BD.view;
  ta.style.left = (wx - v.x) * v.z + 'px'; ta.style.top = (wy - v.y) * v.z + 'px';
  ta.style.fontSize = Math.max(16, 28 * v.z) + 'px';
  ta.style.color = BD.color;
  BD.stage.append(ta); ta.focus();
  let done = false;
  const commit = () => {
    if (done) return; done = true; const t = ta.value.trim(); ta.remove();
    if (t) {
      const cv = document.createElement('canvas').getContext('2d');
      cv.font = '28px "Segoe UI","Amiri",Tahoma,sans-serif';
      let mw = 0; t.split('\n').forEach(ln => { mw = Math.max(mw, cv.measureText(ln).width); });
      const w = Math.min(560, Math.max(160, Math.round(mw + 36)));
      addObject({ kind: 'text', text: t, c: BD.color, x: wx, y: wy, w, size: 28 });
    }
  };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); commit(); } if (e.key === 'Escape') { done = true; ta.remove(); } });
  ta.addEventListener('blur', commit);
}

/* ---------------- inserts ---------------- */
function insertImageFile(f) {
  if (!f || !f.type.startsWith('image/')) return;
  const rd = new FileReader();
  rd.onload = () => {
    const im = new Image();
    im.onload = () => {
      const max = 1400; let { width: w, height: h } = im;
      if (w > max) { h = h * max / w; w = max; }
      const cv = el('canvas', { width: w, height: h }); cv.getContext('2d').drawImage(im, 0, 0, w, h);
      const dataURL = cv.toDataURL(w * h > 400000 ? 'image/jpeg' : 'image/png', 0.9);
      const vw = Math.min(420, w);
      addObject({ kind: 'image', x: BD.view.x + 60, y: BD.view.y + 60, w: vw, ratio: h / w, dataURL });
      toast('Picture placed on the board');
    };
    im.src = rd.result;
  };
  rd.readAsDataURL(f);
}
function insertYouTube() {
  const u = prompt('YouTube link / رابط يوتيوب:'); if (!u) return;
  const m = u.match(/(?:youtube\.com\/(?:watch\?[^#]*v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (!m) { toast('Could not read that YouTube link'); return; }
  addObject({ kind: 'youtube', vid: m[1], x: BD.view.x + 40, y: BD.view.y + 40, w: 460 });
}
function insertAyah() {
  const ov = el('div', { class: 'modalbk' });
  const sSel = el('select', {}, META.map(m => el('option', { value: m[0], text: m[0] + '. ' + m[1] + ' · ' + m[2] })));
  sSel.value = BD._ayahS || 1;
  const aIn = el('input', { type: 'number', min: 1, value: BD._ayahA || 1, style: 'width:80px' });
  const updMax = () => { aIn.max = META[sSel.value - 1][4]; if (+aIn.value > +aIn.max) aIn.value = aIn.max; };
  sSel.onchange = updMax; updMax();
  const enCk = el('input', { type: 'checkbox' }); enCk.checked = BD._ayahEn !== false;
  const box = el('div', { class: 'modal' },
    el('h3', { text: '📖 آية على السبورة · Place an ayah' }),
    el('div', { class: 'row' }, el('label', { text: 'Surah' }), sSel),
    el('div', { class: 'row' }, el('label', { text: 'Ayah' }), aIn, el('label', {}, enCk, ' English translation')),
    el('div', { class: 'row' },
      el('button', {
        class: 'btn', text: 'Place on board', onclick: () => {
          const s = +sSel.value, a = +aIn.value; if (!ayahIndex.has(s + ':' + a)) { toast('No such ayah'); return; }
          BD._ayahS = s; BD._ayahA = a; BD._ayahEn = enCk.checked;
          addObject({ kind: 'ayah', s, a, en: enCk.checked, x: BD.view.x + 50, y: BD.view.y + 50, w: 420 });
          ov.remove();
        }
      }),
      el('button', { class: 'btn alt', text: 'Cancel', onclick: () => ov.remove() })));
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* ---------------- board file save/load + PNG export ---------------- */
function saveBoardFile() {
  const out = { app: 'tabarak-board', version: 2, bg: BD.bg, pattern: BD.pattern, pages: BD.pages, i: BD.i };
  const a = el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' })), download: 'tabarak-board.json' });
  document.body.append(a); a.click(); a.remove(); toast('Board file saved to Downloads');
}
function loadBoardFile(f) {
  if (!f) return;
  f.text().then(t => {
    const j = JSON.parse(t);
    if (j.app !== 'tabarak-board') throw new Error('not a board file');
    if (pg().strokes.length || pg().objects.length || BD.pages.length > 1) { if (!confirm('Replace the current board with this file?')) return; }
    BD.pages = (j.pages && j.pages.length ? j.pages : [{ strokes: [], objects: [] }]).map(p => ({ strokes: p.strokes || [], objects: p.objects || [] }));
    BD.i = Math.min(j.i || 0, BD.pages.length - 1);
    BD.bg = BOARD_BG[j.bg] ? j.bg : 'white'; BD.pattern = PATTERNS[j.pattern] ? j.pattern : 'plain';
    BD.hist = []; BD.redo = [];
    BD.bgSel.value = BD.bg; BD.patSel.value = BD.pattern;
    renderBg(); renderObjects(); renderInk(); updPageLbl(); bdSave();
    toast('Board loaded');
  }).catch(err => toast('Could not open: ' + err.message, 4000));
}
function wrapLines(ctx, text, maxW) {
  const words = String(text).split(/\s+/); const lines = []; let cur = '';
  words.forEach(w => { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; });
  if (cur) lines.push(cur); return lines;
}
async function exportPNG() {
  const r = BD.stage.getBoundingClientRect(); const sc = 2;
  const W = Math.round(r.width * sc), H = Math.round(r.height * sc);
  const cv = el('canvas', { width: W, height: H }); const ctx = cv.getContext('2d');
  const v = BD.view;
  ctx.fillStyle = BOARD_BG[BD.bg]; ctx.fillRect(0, 0, W, H);
  ctx.setTransform(sc * v.z, 0, 0, sc * v.z, -v.x * sc * v.z, -v.y * sc * v.z);
  drawPatternOn(ctx, W / sc, H / sc, v, BD.bg, BD.pattern);
  pg().strokes.forEach(s => drawItem(ctx, s));
  // draw image + ayah cards
  for (const o of pg().objects) {
    if (o.kind === 'image') {
      const im = new Image(); im.src = o.dataURL;
      try { await im.decode(); ctx.drawImage(im, o.x, o.y, o.w, o.w * (o.ratio || 0.7)); } catch (e) { }
    } else if (o.kind === 'ayah') {
      const row = AYAT[ayahIndex.get(o.s + ':' + o.a)];
      const pad = 16; let y = o.y + pad;
      ctx.save();
      ctx.font = '30px "Amiri Quran","Amiri",serif'; ctx.direction = 'rtl'; ctx.textAlign = 'right';
      const arLines = wrapLines(ctx, row[4] + ' ﴿' + o.a + '﴾', o.w - pad * 2);
      let enLines = [];
      if (o.en) { ctx.font = '14px "Segoe UI",sans-serif'; ctx.direction = 'ltr'; enLines = wrapLines(ctx, row[6], o.w - pad * 2); }
      const hh = pad + arLines.length * 44 + (o.en ? enLines.length * 20 + 10 : 0) + 22 + pad;
      ctx.direction = 'ltr'; ctx.textAlign = 'left';
      ctx.fillStyle = '#fffdf6'; ctx.strokeStyle = '#c9a44a'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(o.x, o.y, o.w, hh, 10) : ctx.rect(o.x, o.y, o.w, hh); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#1e2a33'; ctx.font = '30px "Amiri Quran","Amiri",serif'; ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'top';
      arLines.forEach(ln => { ctx.fillText(ln, o.x + o.w - pad, y); y += 44; });
      if (o.en) { y += 6; ctx.direction = 'ltr'; ctx.textAlign = 'left'; ctx.fillStyle = '#445'; ctx.font = '14px "Segoe UI",sans-serif'; enLines.forEach(ln => { ctx.fillText(ln, o.x + pad, y); y += 20; }); }
      ctx.fillStyle = '#8a7639'; ctx.font = '11px "Segoe UI",sans-serif'; ctx.fillText(META[o.s - 1][2] + ' ' + o.s + ':' + o.a, o.x + pad, o.y + hh - pad + 2);
      ctx.restore();
    } else if (o.kind === 'text') {
      ctx.save(); ctx.fillStyle = o.c || '#12304a';
      ctx.font = (o.size || 28) + 'px "Segoe UI","Amiri",Tahoma,sans-serif';
      ctx.textBaseline = 'top';
      const rtl = /[\u0600-\u06FF]/.test(o.text);
      ctx.direction = rtl ? 'rtl' : 'ltr'; ctx.textAlign = rtl ? 'right' : 'left';
      let ty = o.y + 8; const lh = (o.size || 28) * 1.4;
      for (const raw of String(o.text).split('\n')) {
        const lines = wrapLines(ctx, raw || ' ', o.w - 20);
        lines.forEach(ln => { ctx.fillText(ln, rtl ? o.x + o.w - 10 : o.x + 10, ty); ty += lh; });
      }
      ctx.restore();
    } else if (o.kind === 'youtube') {
      ctx.save(); ctx.fillStyle = '#111'; ctx.fillRect(o.x, o.y, o.w, o.w * 9 / 16);
      ctx.fillStyle = '#f00'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(o.x + o.w / 2 - 34, o.y + o.w * 9 / 32 - 24, 68, 48, 12) : ctx.rect(o.x + o.w / 2 - 34, o.y + o.w * 9 / 32 - 24, 68, 48); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(o.x + o.w / 2 - 10, o.y + o.w * 9 / 32 - 13); ctx.lineTo(o.x + o.w / 2 - 10, o.y + o.w * 9 / 32 + 13); ctx.lineTo(o.x + o.w / 2 + 16, o.y + o.w * 9 / 32); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const a = el('a', { download: 'tabarak-board-page' + (BD.i + 1) + '.png', href: cv.toDataURL('image/png') });
  document.body.append(a); a.click(); a.remove();
}

/* -------- hide/show all tools (Medo: one button hides, one shows) -------- */
function setBoardToolsHidden(h) { document.body.classList.toggle('tools-hidden', !!h); DB.set('settings:hideTools', !!h); }

/* ---------------- toolbar ---------------- */
let zoomLbl = null;
function zoomLabel() { if (zoomLbl) zoomLbl.textContent = Math.round(BD.view.z * 100) + '%'; }
function buildBoardUI(v) {
  const stage = el('div', { class: 'padstage' });
  BD.stage = stage;
  BD.bgCv = el('canvas', { class: 'padcv bgcv' });
  BD.inkCv = el('canvas', { class: 'padcv inkcv' });
  BD.objLayer = el('div', { class: 'objlayer' });
  stage.append(BD.bgCv, BD.inkCv, BD.objLayer);

  const tb = {};
  let stickPop = null;
  const tool = (k, label, title) => {
    const b = el('button', { class: 'ptool' + (BD.tool === k ? ' on' : ''), title, onclick: () => {
      BD.tool = k; Object.entries(tb).forEach(([kk, bb]) => bb.classList.toggle('on', kk === k)); stage.classList.toggle('panning', k === 'pan');
      if (stickPop) { stickPop.remove(); stickPop = null; }
      if (k === 'sticker') {
        const EMO = ['⭐', '😀', '❤️', '✅', '🎈', '👏', '🌙', '☀️', '🌸', '🎁', '🔥', '💡'];
        stickPop = el('div', { class: 'stickpop' }, EMO.map(em => el('button', { class: 'stickbtn', onclick: () => { BD.sticker = em; tb.sticker.textContent = em; stickPop.remove(); stickPop = null; } }, em)));
        b.after(stickPop);
      }
    } }, label);
    tb[k] = b; return b;
  };
  const row1 = el('div', { class: 'padrow' });
  row1.append(
    el('button', { class: 'ptool', title: 'Hide the tools · إخفاء الأدوات', onclick: () => setBoardToolsHidden(true) }, '➖ إخفاء الأدوات'), el('span', { class: 'sep' }),
    tool('pen', '✏️', 'Pen · قلم'), tool('hl', '🖍', 'Marker · هايلايتر'), tool('er', '🧽', 'Eraser · ممحاة'),
    el('span', { class: 'sep' }),
    tool('line', '╱', 'Line · خط'), tool('arrow', '➤', 'Arrow · سهم'), tool('rect', '▭', 'Rectangle · مستطيل'),
    tool('ellipse', '◯', 'Circle · دائرة'), tool('tri', '△', 'Triangle · مثلث'),
    tool('text', 'T', 'Text · نص'), tool('laser', '🔴', 'Laser pointer · مؤشر'), tool('pan', '✋', 'Move the board · تحريك'), tool('sticker', '😀', 'Stickers · ملصقات'),
    el('span', { class: 'sep' }));
  const sws = [];
  INK2.forEach(c => {
    const b = el('button', { class: 'psw' + (BD.color === c ? ' on' : ''), style: 'background:' + c, title: 'Colour', onclick: () => { BD.color = c; if (BD.tool === 'er') tb.pen.click(); sws.forEach(x => x.classList.toggle('on', x === b)); } });
    sws.push(b); row1.append(b);
  });
  const sz = el('input', { type: 'range', min: 1, max: 24, value: BD.size, title: 'Thickness', oninput: () => { BD.size = +sz.value; dot.style.width = dot.style.height = (3 + BD.size) + 'px'; } });
  const dot = el('span', { class: 'sizedot', style: `width:${3 + BD.size}px;height:${3 + BD.size}px` });
  row1.append(sz, dot);

  const row2 = el('div', { class: 'padrow' });
  pageLbl = el('span', { class: 'small', style: 'min-width:48px;text-align:center' });
  BD.bgSel = el('select', {
    title: 'Board colour · لون السبورة', onchange: () => {
      BD.bg = BD.bgSel.value; renderBg(); bdSave();
      if (isDarkBg(BD.bg) && BD.color === '#111111') { sws[1].click(); }
    }
  }, ...Object.keys(BOARD_BG).map(k => el('option', { value: k, text: BG_LABELS[k] })));
  BD.bgSel.value = BD.bg;
  BD.patSel = el('select', { title: 'Background lines · خلفية', onchange: () => { BD.pattern = BD.patSel.value; renderBg(); bdSave(); } },
    ...Object.keys(PATTERNS).map(k => el('option', { value: k, text: PATTERNS[k] })));
  BD.patSel.value = BD.pattern;
  zoomLbl = el('button', { class: 'ptool', title: 'Reset zoom', onclick: () => { BD.view = { x: 0, y: 0, z: 1 }; viewChanged(); zoomLabel(); bdSave(); } }, '100%');
  const imgIn = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: (e) => { insertImageFile(e.target.files[0]); e.target.value = ''; } });
  const fileIn = el('input', { type: 'file', accept: '.json', hidden: true, onchange: (e) => { loadBoardFile(e.target.files[0]); e.target.value = ''; } });
  row2.append(
    el('button', { class: 'ptool', title: 'Undo (Ctrl+Z)', onclick: undo }, '↩'), el('button', { class: 'ptool', title: 'Redo', onclick: redoOne }, '↪'),
    el('button', { class: 'ptool', title: 'Clear this page · مسح الصفحة', onclick: () => { const P = pg(); if (!P.strokes.length) return; if (confirm('Clear everything you drew on this page?')) { pushHist({ k: 'clear', items: P.strokes.slice() }); P.strokes = []; renderInk(); bdSave(); } } }, '🗑'),
    el('span', { class: 'sep' }),
    el('button', { class: 'ptool', title: 'Previous page', onclick: () => gotoPage(BD.i - 1) }, '◀'), pageLbl,
    el('button', { class: 'ptool', title: 'Next page', onclick: () => gotoPage(BD.i + 1) }, '▶'),
    el('button', { class: 'ptool', title: 'New page · صفحة جديدة', onclick: () => { BD.pages.splice(BD.i + 1, 0, { strokes: [], objects: [] }); gotoPage(BD.i + 1); } }, '＋'),
    el('button', { class: 'ptool', title: 'Delete page · حذف الصفحة', onclick: () => { if (BD.pages.length > 1 && confirm('Delete this page?')) { BD.pages.splice(BD.i, 1); gotoPage(BD.i); } } }, '✕'),
    el('span', { class: 'sep' }), BD.bgSel, BD.patSel, el('span', { class: 'sep' }),
    el('button', { class: 'ptool', title: 'Zoom out', onclick: () => { const r = BD.inkCv.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1 / 1.3); } }, '−'),
    zoomLbl,
    el('button', { class: 'ptool', title: 'Zoom in', onclick: () => { const r = BD.inkCv.getBoundingClientRect(); zoomAt(r.left + r.width / 2, r.top + r.height / 2, 1.3); } }, '＋'),
    el('span', { class: 'sep' }),
    el('button', { class: 'ptool', title: 'Put a picture on the board · صورة', onclick: () => imgIn.click() }, '🖼'),
    el('button', { class: 'ptool', title: 'Put a YouTube video on the board · فيديو', onclick: insertYouTube }, '▶'),
    el('button', { class: 'ptool', title: 'Put an ayah on the board · آية', onclick: insertAyah }, '📖 آية'),
    el('span', { class: 'sep' }),
    el('button', { class: 'ptool', title: 'Save board to a file · حفظ السبورة', onclick: saveBoardFile }, '💾'),
    el('button', { class: 'ptool', title: 'Open a saved board file · استيراد سبورة', onclick: () => fileIn.click() }, '📂'),
    el('button', { class: 'ptool', title: 'Download page as picture · تصدير صورة', onclick: exportPNG }, '⬇ PNG'),
    imgIn, fileIn);
  const showBtn = el('button', { class: 'toolshow', title: 'Show the tools · إظهار الأدوات', onclick: () => setBoardToolsHidden(false) }, '➕ إظهار الأدوات');
  stage.append(showBtn);
  v.append(el('div', { class: 'padbar col' }, row1, row2), stage);
  updPageLbl(); zoomLabel();

  BD.inkCv.addEventListener('pointerdown', onDown);
  BD.inkCv.addEventListener('pointermove', onMove);
  BD.inkCv.addEventListener('pointerup', onUp);
  BD.inkCv.addEventListener('pointercancel', onUp);
  BD.inkCv.addEventListener('contextmenu', e => e.preventDefault());
  BD.inkCv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.12 : 1 / 1.12); }, { passive: false });
  new ResizeObserver(fitCanvases).observe(stage); setTimeout(fitCanvases, 0);

  // paste image onto board
  document.addEventListener('paste', (e) => {
    if (S.view !== 'board') return;
    const f = [...(e.clipboardData ? e.clipboardData.files : [])].find(x => x.type.startsWith('image/'));
    if (f) { e.preventDefault(); insertImageFile(f); }
  });
  document.addEventListener('keydown', e => {
    if (S.view !== 'board') return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === 'z' && !e.target.closest('textarea,input')) { e.preventDefault(); undo(); }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'Z')) && !e.target.closest('textarea,input')) { e.preventDefault(); redoOne(); }
  });
}

async function openBoard() {
  setView('board');
  const v = $('#boardView');
  if (!BD.inited) {
    BD.inited = true;
    let saved = await DB.get('board2');
    if (!saved) {
      const old = await DB.get('board');
      if (old && old.pages) {
        saved = { pages: old.pages.map(p => ({ strokes: Array.isArray(p) ? p : (p.strokes || []), objects: [] })), i: old.i || 0, bg: old.bg || 'white', pattern: 'plain' };
      }
    }
    if (saved) {
      BD.pages = (saved.pages && saved.pages.length ? saved.pages : [{ strokes: [], objects: [] }]).map(p => ({ strokes: p.strokes || [], objects: (p.objects || []).filter(o => o && o.kind) }));
      BD.i = Math.min(saved.i || 0, BD.pages.length - 1);
      BD.bg = BOARD_BG[saved.bg] ? saved.bg : 'white';
      BD.pattern = PATTERNS[saved.pattern] ? saved.pattern : 'plain';
      if (saved.view && saved.view.z) BD.view = saved.view;
    }
    if (isDarkBg(BD.bg)) BD.color = '#ffffff';
    buildBoardUI(v);
    renderObjects(); renderBg(); renderInk();
  } else setTimeout(fitCanvases, 0);
}
$('#btnBoard').onclick = openBoard;

/* ---------------- simple pad for draw-over-page overlay (unchanged behaviour) ---------------- */
function Pad(host, opts) {
  opts = opts || {};
  const P = { tool: 'pen', color: '#111111', size: 4, strokes: [], redo: [], onchange: opts.onchange || (() => { }), scrollMode: false };
  const cv = el('canvas', { class: 'padcv' }); host.append(cv);
  const ctx = cv.getContext('2d');
  let W = 0, H = 0, cur = null, raf = 0;
  function fit() {
    const r = host.getBoundingClientRect(); const dpr = window.devicePixelRatio || 1;
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); draw();
  }
  function path(s) {
    const p = s.p; ctx.beginPath();
    if (p.length <= 2) { ctx.arc(p[0], p[1], Math.max(0.5, s.w / 2), 0, 7); return true; }
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length - 2; i += 2) { const mx = (p[i] + p[i + 2]) / 2, my = (p[i + 1] + p[i + 3]) / 2; ctx.quadraticCurveTo(p[i], p[i + 1], mx, my); }
    ctx.lineTo(p[p.length - 2], p[p.length - 1]); return false;
  }
  function one(s) {
    ctx.save();
    ctx.globalCompositeOperation = s.t === 'er' ? 'destination-out' : 'source-over';
    ctx.globalAlpha = s.t === 'hl' ? 0.35 : 1;
    ctx.strokeStyle = ctx.fillStyle = s.t === 'er' ? '#000' : s.c;
    ctx.lineWidth = s.w; ctx.lineCap = s.t === 'hl' ? 'butt' : 'round'; ctx.lineJoin = 'round';
    const dot = path(s); dot ? ctx.fill() : ctx.stroke(); ctx.restore();
  }
  function draw() { ctx.clearRect(0, 0, W, H); P.strokes.forEach(one); if (cur) one(cur); }
  function sched() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * 10) / 10, Math.round((e.clientY - r.top) * 10) / 10]; };
  cv.addEventListener('pointerdown', e => {
    if (P.scrollMode || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (err) { }
    const w = P.tool === 'er' ? P.size * 3 : P.tool === 'hl' ? P.size * 3 : P.size;
    cur = { t: P.tool, c: P.color, w, p: pos(e) }; sched();
  });
  cv.addEventListener('pointermove', e => {
    if (!cur) return; e.preventDefault();
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
    (evs.length ? evs : [e]).forEach(x => { const q = pos(x); const n = cur.p.length; if (Math.abs(q[0] - cur.p[n - 2]) + Math.abs(q[1] - cur.p[n - 1]) > 0.8) cur.p.push(q[0], q[1]); });
    sched();
  });
  const end = () => { if (!cur) return; P.strokes.push(cur); cur = null; P.redo = []; draw(); P.onchange(); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  cv.addEventListener('contextmenu', e => e.preventDefault());
  P.undo = () => { const s = P.strokes.pop(); if (s) { P.redo.push(s); draw(); P.onchange(); } };
  P.redoOne = () => { const s = P.redo.pop(); if (s) { P.strokes.push(s); draw(); P.onchange(); } };
  P.clear = () => { if (!P.strokes.length) return; P.redo = P.strokes.slice().reverse(); P.strokes = []; draw(); P.onchange(); };
  P.load = (arr) => { P.strokes = arr || []; P.redo = []; draw(); };
  P.setScroll = (v) => { P.scrollMode = v; cv.style.pointerEvents = v ? 'none' : 'auto'; };
  P.png = (bg) => { const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height; const c = o.getContext('2d'); if (bg) { c.fillStyle = bg; c.fillRect(0, 0, o.width, o.height); } c.drawImage(cv, 0, 0); return o; };
  P.fit = fit; new ResizeObserver(fit).observe(host); setTimeout(fit, 0);
  return P;
}

function padToolbar(P, extra) {
  const bar = el('div', { class: 'padbar' });
  const tb = {};
  const tool = (k, label, title) => { const b = el('button', { class: 'ptool' + (P.tool === k ? ' on' : ''), title, onclick: () => { P.tool = k; Object.entries(tb).forEach(([kk, bb]) => bb.classList.toggle('on', kk === k)); } }, label); tb[k] = b; return b; };
  bar.append(tool('pen', '✏️ Pen', 'Pen'), tool('hl', '🖍 Marker', 'Transparent marker'), tool('er', '🧽 Eraser', 'Eraser'), el('span', { class: 'sep' }));
  const sws = [];
  INK2.forEach(c => { const b = el('button', { class: 'psw' + (P.color === c ? ' on' : ''), style: 'background:' + c, title: 'Colour', onclick: () => { P.color = c; if (P.tool === 'er') tb.pen.click(); sws.forEach(x => x.classList.toggle('on', x === b)); } }); sws.push(b); bar.append(b); });
  const sz = el('input', { type: 'range', min: 1, max: 24, value: P.size, title: 'Thickness', oninput: () => { P.size = +sz.value; dot.style.width = dot.style.height = (3 + P.size) + 'px'; } });
  const dot = el('span', { class: 'sizedot', style: `width:${3 + P.size}px;height:${3 + P.size}px` });
  bar.append(el('span', { class: 'sep' }), el('span', { class: 'small', text: 'Size' }), sz, dot, el('span', { class: 'sep' }));
  bar.append(el('button', { class: 'ptool', title: 'Undo', onclick: () => P.undo() }, '↩ Undo'), el('button', { class: 'ptool', title: 'Redo', onclick: () => P.redoOne() }, '↪ Redo'),
    el('button', { class: 'ptool', title: 'Clear', onclick: () => { if (!P.strokes.length || confirm('Clear everything you drew here?')) P.clear(); } }, '🗑 Clear'));
  (extra || []).forEach(x => bar.append(x));
  return bar;
}

/* ----- draw over Quran / book pages ----- */
const OV = { on: false, pad: null, root: null };
function toggleOverlay(force) {
  const on = force !== undefined ? force : !OV.on; if (on === OV.on) return;
  OV.on = on; $('#btnOverlay').classList.toggle('on', on);
  if (!on) { OV.root.remove(); OV.root = null; OV.pad = null; return; }
  const r = $('#main').getBoundingClientRect();
  const root = el('div', { id: 'ovRoot' }); const stage = el('div', { class: 'padstage ov' });
  root.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
  const pad = Pad(stage);
  const sc = el('button', { class: 'ptool', title: 'Turn on to scroll or tap the page underneath. Turn off to draw again.', onclick: () => { pad.setScroll(!pad.scrollMode); sc.classList.toggle('on', pad.scrollMode); stage.classList.toggle('through', pad.scrollMode); } }, '✋ Scroll page');
  const close = el('button', { class: 'ptool danger', title: 'Close drawing', onclick: () => { if (!pad.strokes.length || confirm('Close drawing? What you drew over this page will be removed.')) toggleOverlay(false); } }, '✕ Done');
  const png = el('button', { class: 'ptool', title: 'Download your drawing (transparent picture)', onclick: () => { const o = pad.png(null); const a = el('a', { download: 'tabarak-drawing.png', href: o.toDataURL('image/png') }); document.body.append(a); a.click(); a.remove(); } }, '⬇ Save');
  const bar = padToolbar(pad, [el('span', { class: 'sep' }), sc, png, close]);
  root.append(bar, stage); document.body.append(root); OV.root = root; OV.pad = pad;
  pad.color = '#d62828'; bar.querySelectorAll('.psw').forEach((b, i) => b.classList.toggle('on', i === 2));
  toast('Draw on the page. Tap "Scroll page" to scroll, "Done" to close.', 3500);
}
$('#btnOverlay').onclick = () => toggleOverlay();
const _sv = setView;
setView = function (v) { if (OV.on) toggleOverlay(false); _sv(v); $('#btnOverlay').hidden = !(v === 'quran' || v === 'doc'); };
