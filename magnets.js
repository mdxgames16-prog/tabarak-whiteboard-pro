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
/* every haraka he asked for, each with the name shown under it in the sheet.
   The two sukun forms are the ordinary one (U+0652) and the Quranic one (U+06E1). */
const MAG_HARAKAT = [
  { ch: '\u064E', name: 'فتحة', en: 'fatha' },
  { ch: '\u0650', name: 'كسرة', en: 'kasra' },
  { ch: '\u064F', name: 'ضمة', en: 'damma' },
  { ch: '\u0652', name: 'سكون', en: 'sukun' },
  { ch: '\u06E1', name: 'سكون قرآني', en: 'quranic sukun' },
  { ch: '\u064B', name: 'تنوين فتح', en: 'fathatan' },
  { ch: '\u064C', name: 'تنوين ضم', en: 'dammatan' },
  { ch: '\u064D', name: 'تنوين كسر', en: 'kasratan' },
  { ch: '\u0651', name: 'شدة', en: 'shadda' },
  { ch: '\u0651\u064E', name: 'شدة وفتحة', en: 'shadda + fatha' },
  { ch: '\u0651\u0650', name: 'شدة وكسرة', en: 'shadda + kasra' },
  { ch: '\u0651\u064F', name: 'شدة وضمة', en: 'shadda + damma' },
  { ch: '\u0651\u064B', name: 'شدة وتنوين فتح', en: 'shadda + fathatan' },
  { ch: '\u0651\u064D', name: 'شدة وتنوين كسر', en: 'shadda + kasratan' },
  { ch: '\u0670', name: 'ألف خنجرية', en: 'dagger alef' },
];
const MAG_MARK_CHARS = MAG_HARAKAT.map(h => h.ch);

const MAG_STAMPS = [
  { key: 'perfect', ar: 'رائع', en: 'PERFECT', color: '#7b3fd0', sound: 'fanfare' },
  { key: 'mumtaz', ar: 'ممتاز', en: 'EXCELLENT', color: '#c9a44a', sound: 'fanfare' },
  { key: 'ahsant', ar: 'أحسنت', en: 'VERY GOOD', color: '#1565c0', sound: 'applause' },
  { key: 'good', ar: 'جيد', en: 'GOOD', color: '#1b8a3a', sound: 'correct' },
  { key: 'sah', ar: 'صح', en: 'CORRECT', color: '#1b8a3a', sound: 'correct' },
  { key: 'khata', ar: 'خطأ', en: 'WRONG', color: '#d62828', sound: 'wrong' },
  { key: 'tryagain', ar: 'حاول تاني', en: 'TRY AGAIN', color: '#e08600', sound: 'wrong' },
];

/* the celebration pictures: what lands on the board when he wants the class to clap */
const MAG_CELEBS = [
  { key: 'clap', ar: 'تصفيق', en: 'WELL DONE', color: '#c9a44a', sound: 'applause' },
  { key: 'bravo', ar: 'برافو', en: 'BRAVO', color: '#7b3fd0', sound: 'fanfare' },
  { key: 'star', ar: 'نجمة', en: 'STAR', color: '#1fa6d8', sound: 'correct' },
];

function magEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}

/* render a lone haraka on a scratch canvas and measure its real ink box by reading the
   pixels: combining marks report unreliable metrics, and this is exact for any font */
function magMarkInk(ch, color) {
  const S = 220;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const c = cv.getContext('2d');
  c.font = '170px "Amiri Quran","Amiri","Scheherazade New",serif';
  c.fillStyle = color || '#12304a';
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillText(ch, S / 2, S * 0.72);
  let d;
  try { d = c.getImageData(0, 0, S, S).data; } catch (e) { return null; }
  let minX = S, minY = S, maxX = -1, maxY = -1;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (d[(y * S + x) * 4 + 3] > 10) {
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { cv, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/* draw one glyph onto a transparent square and return it as a picture */
function magGlyphPNG(ch, color, box) {
  const dpr = 2, S = box || 96;
  const cv = document.createElement('canvas');
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const isMark = MAG_MARK_CHARS.indexOf(ch) >= 0;
  ctx.fillStyle = color || '#12304a';
  if (isMark) {
    /* a lone haraka sits on a faint dotted circle so it can be seen, read and placed */
    ctx.strokeStyle = '#12304a26'; ctx.lineWidth = Math.max(1.4, S * 0.014);
    ctx.setLineDash([S * 0.02, S * 0.026]);
    ctx.beginPath(); ctx.arc(S / 2, S / 2, S * 0.29, 0, 7); ctx.stroke();
    ctx.setLineDash([]);
    const ink = magMarkInk(ch, color || '#12304a');
    if (ink) {
      const want = S * 0.5;
      const sc = Math.min(want / ink.h, (S * 0.62) / ink.w);
      const w = ink.w * sc, h = ink.h * sc;
      ctx.drawImage(ink.cv, ink.x, ink.y, ink.w, ink.h, (S - w) / 2, (S - h) / 2, w, h);
    }
  } else {
    ctx.font = (ch === 'لا' ? Math.round(S * 0.62) : Math.round(S * 0.7)) + 'px "Amiri Quran","Amiri",serif';
    ctx.fillText(ch, S / 2, S / 2 + S * 0.04);
  }
  return cv.toDataURL('image/png');
}

/* ---------------- the stamp artwork ---------------- */
/* letterspaced capitals, the way a real rubber stamp prints them */
function magSpaced(ctx, text, cx, y, size, gap) {
  ctx.save();
  ctx.font = '700 ' + size + 'px "Segoe UI","Helvetica Neue",Arial,sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  let w = 0;
  for (const ch of text) w += ctx.measureText(ch).width + gap;
  w -= gap;
  let x = cx - w / 2;
  for (const ch of text) {
    ctx.fillText(ch, x, y);
    x += ctx.measureText(ch).width + gap;
  }
  ctx.restore();
}

/* a small four-point sparkle */
function magStar(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fill();
}

/* the stamp itself: a tilted double ring, the Arabic word on top, the English word
   printed underneath, ink slightly transparent like a real stamp */
function magStampPNG(st) {
  const dpr = 2, S = 200;
  const cv = document.createElement('canvas');
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);
  ctx.rotate(-7 * Math.PI / 180);

  const ink = st.color, R = S * 0.44;
  ctx.globalAlpha = 0.94;
  ctx.strokeStyle = ink; ctx.fillStyle = ink;

  ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, R, 0, 7); ctx.stroke();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, R - 11, 0, 7); ctx.stroke();

  /* the Arabic word, shrunk to fit the ring */
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let fs = 46;
  const setAr = () => { ctx.font = '700 ' + fs + 'px "Amiri","Amiri Quran",serif'; };
  setAr();
  while (ctx.measureText(st.ar).width > R * 1.26 && fs > 16) { fs -= 2; setAr(); }
  ctx.fillText(st.ar, 0, -16);

  /* thin rule, then the English word */
  ctx.globalAlpha = 0.6; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-R * 0.4, 12); ctx.lineTo(R * 0.4, 12); ctx.stroke();
  ctx.globalAlpha = 0.94;
  magSpaced(ctx, st.en, 0, 34, 14, 2.2);

  /* two sparkles in the ring, top and bottom */
  ctx.globalAlpha = 0.8;
  magStar(ctx, 0, -R + 15, 5.5);
  magStar(ctx, 0, R - 15, 5.5);

  return cv.toDataURL('image/png');
}

/* a stylised clapping hand, drawn as paths so it never depends on an emoji font */
function magHand(ctx, s, dir) {
  ctx.save();
  ctx.scale(dir, 1);
  ctx.rotate(-0.2 * dir);
  /* palm */
  const r = s * 0.1;
  const px = -s * 0.2, py = -s * 0.08, pw = s * 0.4, ph = s * 0.42;
  ctx.beginPath();
  ctx.moveTo(px + r, py);
  ctx.lineTo(px + pw - r, py);
  ctx.quadraticCurveTo(px + pw, py, px + pw, py + r);
  ctx.lineTo(px + pw, py + ph - r);
  ctx.quadraticCurveTo(px + pw, py + ph, px + pw - r, py + ph);
  ctx.lineTo(px + r, py + ph);
  ctx.quadraticCurveTo(px, py + ph, px, py + ph - r);
  ctx.lineTo(px, py + r);
  ctx.quadraticCurveTo(px, py, px + r, py);
  ctx.closePath();
  ctx.fill();
  /* four fingers pointing up */
  const fx = [-0.145, -0.048, 0.048, 0.145];
  const len = [0.3, 0.36, 0.34, 0.27];
  for (let i = 0; i < 4; i++) {
    const w = s * 0.078, x = fx[i] * s, top = py - len[i] * s;
    ctx.beginPath();
    ctx.moveTo(x - w / 2, py + 2);
    ctx.lineTo(x - w / 2, top + w);
    ctx.quadraticCurveTo(x - w / 2, top, x, top);
    ctx.quadraticCurveTo(x + w / 2, top, x + w / 2, top + w);
    ctx.lineTo(x + w / 2, py + 2);
    ctx.closePath();
    ctx.fill();
  }
  /* thumb */
  ctx.save();
  ctx.translate(-s * 0.22, s * 0.06);
  ctx.rotate(0.7);
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.1, s * 0.062, s * 0.14, 0, 0, 7);
  ctx.fill();
  ctx.restore();
  /* wrist */
  ctx.beginPath();
  ctx.rect(-s * 0.13, py + ph - 2, s * 0.26, s * 0.12);
  ctx.fill();
  ctx.restore();
}

/* the celebration picture that lands on the board: rays, sparkles, hands for the clap */
function magCelebPNG(c) {
  const dpr = 2, S = 240;
  const cv = document.createElement('canvas');
  cv.width = S * dpr; cv.height = S * dpr;
  const ctx = cv.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.translate(S / 2, S / 2);

  const col = c.color, R = S * 0.47;

  /* soft disc behind everything */
  ctx.globalAlpha = 0.1; ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.78, 0, 7); ctx.fill();

  /* rays */
  ctx.globalAlpha = 0.45; ctx.strokeStyle = col; ctx.lineCap = 'round';
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    const long = i % 2 === 0;
    ctx.lineWidth = long ? 5 : 3;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * R * 0.7, Math.sin(a) * R * 0.7);
    ctx.lineTo(Math.cos(a) * R * (long ? 0.99 : 0.9), Math.sin(a) * R * (long ? 0.99 : 0.9));
    ctx.stroke();
  }

  /* the disc */
  ctx.globalAlpha = 1; ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(0, 0, R * 0.66, 0, 7); ctx.fill();
  ctx.strokeStyle = col; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.66, 0, 7); ctx.stroke();
  ctx.globalAlpha = 0.35; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, R * 0.6, 0, 7); ctx.stroke();

  /* the picture inside the disc */
  ctx.globalAlpha = 1;
  if (c.key === 'clap') {
    ctx.fillStyle = col;
    ctx.save(); ctx.translate(-R * 0.135, -R * 0.02); magHand(ctx, R * 0.66, -1); ctx.restore();
    ctx.save(); ctx.translate(R * 0.135, -R * 0.02); magHand(ctx, R * 0.66, 1); ctx.restore();
    /* the little impact sparkle where the two hands meet */
    ctx.globalAlpha = 0.9; ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.lineCap = 'round';
    [[-0.16, -0.34], [0, -0.42], [0.16, -0.34]].forEach(([dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(dx * R, dy * R);
      ctx.lineTo(dx * R * 1.5, dy * R * 1.35);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  } else if (c.key === 'star') {
    ctx.fillStyle = col;
    const pts = 5, outer = R * 0.4, inner = R * 0.17;
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const rr = i % 2 ? inner : outer, a = -Math.PI / 2 + i * Math.PI / pts;
      const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.9;
    magStar(ctx, -R * 0.36, -R * 0.3, 7);
    magStar(ctx, R * 0.34, R * 0.22, 6);
  } else {
    /* bravo: a trophy cup */
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(-R * 0.24, -R * 0.3);
    ctx.lineTo(R * 0.24, -R * 0.3);
    ctx.quadraticCurveTo(R * 0.24, R * 0.12, 0, R * 0.2);
    ctx.quadraticCurveTo(-R * 0.24, R * 0.12, -R * 0.24, -R * 0.3);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = col;
    [-1, 1].forEach(d => { ctx.beginPath(); ctx.arc(d * R * 0.27, -R * 0.16, R * 0.11, d > 0 ? -1.4 : 1.7, d > 0 ? 1.4 : 4.5); ctx.stroke(); });
    ctx.fillRect(-R * 0.035, R * 0.19, R * 0.07, R * 0.1);
    ctx.beginPath(); ctx.ellipse(0, R * 0.31, R * 0.14, R * 0.05, 0, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9;
    magStar(ctx, -R * 0.34, -R * 0.36, 7);
    magStar(ctx, R * 0.33, -R * 0.32, 5.5);
  }

  /* sparkles around the disc */
  ctx.globalAlpha = 0.85; ctx.fillStyle = col;
  magStar(ctx, -R * 0.82, -R * 0.5, 6);
  magStar(ctx, R * 0.8, -R * 0.42, 5);
  magStar(ctx, R * 0.62, R * 0.66, 4.5);
  magStar(ctx, -R * 0.7, R * 0.6, 4);

  return cv.toDataURL('image/png');
}

/* the little burst of confetti on the teacher's screen when a stamp lands */
function magBurst(x, y, color) {
  const host = document.getElementById('boardView');
  if (!host) return;
  const hb = host.getBoundingClientRect();
  const wrap = magEl('div', 'mag-burst');
  wrap.style.left = Math.round(x - hb.left) + 'px';
  wrap.style.top = Math.round(y - hb.top) + 'px';
  const cols = [color || '#c9a44a', '#1fa6d8', '#7b3fd0', '#1b8a3a', '#e08600'];
  for (let i = 0; i < 16; i++) {
    const p = magEl('i', 'mag-conf');
    const a = (i / 16) * Math.PI * 2 + Math.random() * 0.3;
    const d = 46 + Math.random() * 62;
    p.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
    p.style.setProperty('--dy', Math.round(Math.sin(a) * d) + 'px');
    p.style.setProperty('--rot', Math.round(Math.random() * 540 - 270) + 'deg');
    p.style.background = cols[i % cols.length];
    p.style.animationDelay = (Math.random() * 70).toFixed(0) + 'ms';
    wrap.append(p);
  }
  const ring = magEl('i', 'mag-ring');
  ring.style.borderColor = color || '#c9a44a';
  wrap.append(ring);
  host.append(wrap);
  setTimeout(() => wrap.remove(), 1100);
}

function magPlace(dataURL, size, jitter) {
  if (typeof addObject !== 'function' || typeof BD === 'undefined' || !BD.stage) return;
  const r = BD.stage.getBoundingClientRect();
  const v = BD.view;
  const cx = v.x + (r.width / 2) / v.z, cy = v.y + (r.height / 2) / v.z;
  let x, y;
  if (jitter) {
    const j = jitter;
    x = cx - size / 2 + (Math.random() * 2 - 1) * j;
    y = cy - size / 2 + (Math.random() * 2 - 1) * j;
  } else {
    const step = size * 0.72;
    const i = MAG.n % 6, jj = Math.floor(MAG.n / 6) % 3;
    /* the first letter lands near the middle and each next one goes to its left, the way
       a word is written; after six it starts a new line below */
    x = cx + step * 0.4 - i * step;
    /* letters and harakat land in the upper part of the board: the letters sheet covers
       the bottom of the screen, and what he just placed has to be visible */
    y = v.y + (r.height * 0.3) / v.z - size / 2 + jj * step * 0.95;
  }
  MAG.n++;
  addObject({ kind: 'image', dataURL, ratio: 1, x, y, w: size, mag: 1 });
}

/* a stamp or a celebration: picture on the board, its sound, and a burst of confetti.
   They land in tidy pairs around the middle, so a row of grades does not pile up. */
function magDrop(dataURL, size, sound, color) {
  if (typeof addObject === 'function' && typeof BD !== 'undefined' && BD.stage) {
    const r = BD.stage.getBoundingClientRect();
    const v = BD.view;
    /* the tray covers the top of the board, so stamps land in the lower half where
       he can see them arrive */
    const cx = v.x + (r.width / 2) / v.z, cy = v.y + (r.height * 0.66) / v.z;
    const i = MAG.n % 2, j = Math.floor(MAG.n / 2) % 3;
    MAG.n++;
    const dx = (i === 0 ? -1 : 1) * size * 0.5, dy = (j - 1) * size * 0.92;
    addObject({ kind: 'image', dataURL, ratio: 1, x: cx + dx - size / 2, y: cy + dy - size / 2, w: size, mag: 1 });
  }
  try { if (typeof SFX !== 'undefined' && sound && SFX[sound]) SFX[sound](); } catch (e) { }
  if (typeof BD !== 'undefined' && BD.stage) {
    const r = BD.stage.getBoundingClientRect();
    magBurst(r.left + r.width / 2, r.top + r.height / 2, color);
  }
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
    const mrz = magEl('button', 'mag-size', '\u2921');
    mrz.type = 'button';
    mrz.title = 'كبّر أو صغّر · Resize';
    mrz.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      try { mrz.setPointerCapture(e.pointerId); } catch (err) { }
      const start = toWorld(e), ow = o.w;
      const mv = (ev) => {
        const p = toWorld(ev);
        o.w = Math.max(26, Math.min(520, ow + (p[0] - start[0])));
        card.style.width = o.w + 'px';
      };
      const up = () => {
        mrz.removeEventListener('pointermove', mv);
        mrz.removeEventListener('pointerup', up);
        mrz.removeEventListener('pointercancel', up);
        if (o.w !== ow) {
          try { pushHist({ k: 'obj-geo', id: o.id, before: { x: o.x, y: o.y, w: ow }, after: { x: o.x, y: o.y, w: o.w } }); bdSave(); } catch (e2) { }
        }
      };
      mrz.addEventListener('pointermove', mv);
      mrz.addEventListener('pointerup', up);
      mrz.addEventListener('pointercancel', up);
    });
    card.append(mrz);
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
  MAG_HARAKAT.forEach(h => {
    const b = magEl('button', 'mag-mag mag-mark');
    b.type = 'button';
    b.title = h.name + ' · ' + h.en;
    const im = document.createElement('img');
    im.src = magGlyphPNG(h.ch, '#12304a', 140);
    im.alt = h.name;
    b.append(im, magEl('span', 'mag-mkname', h.name));
    b.addEventListener('click', () => magPlace(magGlyphPNG(h.ch, (typeof isDarkBg === 'function' && isDarkBg(BD.bg)) ? '#ffffff' : '#111111', 160), 108));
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

  pop.append(magEl('div', 'mag-stitle', 'أختام التصحيح · Grading stamps'));
  const grid = magEl('div', 'mag-sgrid');
  MAG_STAMPS.forEach(st => {
    const b = magEl('button', 'mag-stamp');
    b.type = 'button';
    b.title = st.ar + ' · ' + st.en;
    const img = document.createElement('img');
    img.src = magStampPNG(st);
    img.alt = st.ar;
    b.append(img);
    b.addEventListener('click', () => magDrop(img.src, 150, st.sound, st.color));
    grid.append(b);
  });
  pop.append(grid);

  pop.append(magEl('div', 'mag-stitle', 'احتفال · Celebrate'));
  const crow = magEl('div', 'mag-cgrid');
  MAG_CELEBS.forEach(c => {
    const b = magEl('button', 'mag-celeb');
    b.type = 'button';
    b.title = c.ar + ' · ' + c.en;
    const img = document.createElement('img');
    img.src = magCelebPNG(c);
    img.alt = c.ar;
    const cap = magEl('span', 'mag-ccap');
    cap.append(magEl('b', '', c.ar), magEl('small', '', c.en));
    b.append(img, cap);
    b.addEventListener('click', () => magDrop(img.src, 200, c.sound, c.color));
    crow.append(b);
  });
  pop.append(crow);

  host.append(pop);
  MAG.stampPop = pop;
  if (btn) {
    const hb = host.getBoundingClientRect(), bb = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.top = Math.round(bb.bottom - hb.top + 6) + 'px';
    pop.style.left = Math.round(Math.min(Math.max(8, bb.left - hb.left - w / 2 + bb.width / 2), hb.width - w - 8)) + 'px';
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
.mag-size{position:absolute;right:-12px;bottom:-12px;width:26px;height:26px;border-radius:50%;border:2px solid #fff;
  background:#1fa6d8;color:#fff;font-size:13px;line-height:1;display:flex;align-items:center;justify-content:center;
  box-shadow:0 2px 8px #0000004d;opacity:0;pointer-events:none;transition:opacity .15s;padding:0;touch-action:none}
.mag-obj.sel .mag-size,.mag-obj:hover .mag-size{opacity:.95;pointer-events:auto}
.mag-mark{flex-direction:column;gap:0;min-height:64px;height:auto;padding:3px 2px 2px;overflow:visible}
.mag-mark img{width:38px;height:38px;object-fit:contain;display:block}
.mag-mkname{font-size:8.5px;color:#41525c;font-weight:700;line-height:1.1;white-space:nowrap}
.mag-stamps{position:absolute;z-index:12;background:#fff;border:1px solid #dcd7c9;border-radius:16px;
  box-shadow:0 16px 40px #0000003d;padding:10px;width:min(340px,calc(100vw - 16px));max-height:62vh;overflow:auto}
.mag-stitle{font-size:11px;font-weight:800;color:#6b7780;letter-spacing:.3px;margin:2px 2px 7px}
.mag-sgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:10px}
.mag-stamp{border:1px solid #eee9db;background:#fdfcf8;border-radius:12px;padding:4px 2px 5px;display:flex;
  flex-direction:column;align-items:center;gap:2px;transition:transform .08s,background .12s,border-color .12s}
.mag-stamp img{width:100%;height:auto;aspect-ratio:1;object-fit:contain;display:block}
.mag-scap,.mag-ccap{display:flex;flex-direction:column;align-items:center;line-height:1.15;width:100%}
.mag-scap b,.mag-ccap b{font-size:11px;color:#12304a;font-weight:800}
.mag-scap small,.mag-ccap small{font-size:8.5px;color:#6b7780;letter-spacing:.3px;font-weight:700}
.mag-stamp:hover{background:#e8f5fb;border-color:#bfe3f3}
.mag-stamp:active{transform:scale(.93)}
.mag-cgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.mag-celeb{border:1px solid #eee9db;background:#fffdf7;border-radius:14px;padding:4px 2px 5px;display:flex;
  flex-direction:column;align-items:center;gap:2px;transition:transform .08s,background .12s,border-color .12s}
.mag-celeb img{width:100%;height:auto;aspect-ratio:1;object-fit:contain;display:block}
.mag-celeb:hover{background:#fdf3e2;border-color:#e8d9b0}
.mag-celeb:active{transform:scale(.93)}
.mag-burst{position:absolute;width:0;height:0;pointer-events:none;z-index:13}
.mag-conf{position:absolute;left:0;top:0;width:7px;height:7px;border-radius:2px;display:block;
  animation:magconf .95s ease-out forwards}
@keyframes magconf{0%{transform:translate(-50%,-50%) rotate(0) scale(1);opacity:1}
  100%{transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) rotate(var(--rot)) scale(.4);opacity:0}}
.mag-ring{position:absolute;left:0;top:0;width:24px;height:24px;border-radius:50%;border:3px solid #c9a44a;
  transform:translate(-50%,-50%) scale(.2);opacity:.9;animation:magring .7s ease-out forwards}
@keyframes magring{0%{transform:translate(-50%,-50%) scale(.2);opacity:.9}
  100%{transform:translate(-50%,-50%) scale(4.4);opacity:0}}
@media (max-width:520px){.mag-grid{grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:5px}
  .mag-mag{min-height:40px;font-size:22px}.mag-sgrid{grid-template-columns:repeat(4,1fr);gap:5px}}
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
