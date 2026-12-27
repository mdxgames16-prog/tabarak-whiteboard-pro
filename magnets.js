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
  { ch: '\u064E', k: 'fatha', name: 'فتحة', en: 'fatha' },
  { ch: '\u0650', k: 'kasra', name: 'كسرة', en: 'kasra' },
  { ch: '\u064F', k: 'damma', name: 'ضمة', en: 'damma' },
  { ch: '\u0652', k: 'sukun', name: 'سكون', en: 'sukun' },
  { ch: '\u06E1', k: 'sukun-quran', name: 'سكون قرآني', en: 'quranic sukun' },
  { ch: '\u064B', k: 'fathatan', name: 'تنوين فتح', en: 'fathatan' },
  { ch: '\u064C', k: 'dammatan', name: 'تنوين ضم', en: 'dammatan' },
  { ch: '\u064D', k: 'kasratan', name: 'تنوين كسر', en: 'kasratan' },
  { ch: '\u0651', k: 'shadda', name: 'شدة', en: 'shadda' },
  { ch: '\u0651\u064E', k: 'shadda-fatha', name: 'شدة وفتحة', en: 'shadda + fatha' },
  { ch: '\u0651\u0650', k: 'shadda-kasra', name: 'شدة وكسرة', en: 'shadda + kasra' },
  { ch: '\u0651\u064F', k: 'shadda-damma', name: 'شدة وضمة', en: 'shadda + damma' },
  { ch: '\u0651\u064B', k: 'shadda-fathatan', name: 'شدة وتنوين فتح', en: 'shadda + fathatan' },
  { ch: '\u0651\u064D', k: 'shadda-kasratan', name: 'شدة وتنوين كسر', en: 'shadda + kasratan' },
  { ch: '\u0670', k: 'dagger-alef', name: 'ألف خنجرية', en: 'dagger alef' },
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

/* ---------------- the harakat pictures ---------------- */
/* Each haraka is its own picture file, drawn once from the board's own Quranic face at a big
   size and saved in the app: it looks the same on every phone and does not depend on a font
   loading or on the browser measuring a lone mark correctly (that is what made them blobs). */
/* the fifteen harakat as pictures, drawn once from the board's own Quranic face at a big size
   and kept here so every phone shows the same correct shape without depending on a font. */
const MAG_MARK_PNG = {
  'fatha': 'data:image/png;base64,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',
  'kasra': 'data:image/png;base64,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',
  'damma': 'data:image/png;base64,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',
  'sukun': 'data:image/png;base64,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',
  'sukun-quran': 'data:image/png;base64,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',
  'fathatan': 'data:image/png;base64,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',
  'dammatan': 'data:image/png;base64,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',
  'kasratan': 'data:image/png;base64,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',
  'shadda': 'data:image/png;base64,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',
  'shadda-fatha': 'data:image/png;base64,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',
  'shadda-kasra': 'data:image/png;base64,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',
  'shadda-damma': 'data:image/png;base64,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',
  'shadda-fathatan': 'data:image/png;base64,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',
  'shadda-kasratan': 'data:image/png;base64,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',
  'dagger-alef': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASwAAAEsBAMAAACLU5NGAAAAGFBMVEVHcEwQL0gDJkEMK0URL0kRL0oQMEgSMEq0ejmJAAAAB3RSTlMALw8f45dg8aKe3wAAA3dJREFUeNrtnFtu2zAQRdXhBspoA6K4AVFaRP+7hi6hQLZfP2oESFPZlC7JK/sODCjOh3U0nBcpcrpOIpFIJDwS/E0mJqxf7zf5KSxhCUtYwhKWsIQlLGEJS1jCEpawhCUsYQlLWMISlrCEJSxhCUtYwhKWsIQlLGEJS1jCEpawhCUsYQlLWMISlrCEJSxhCUtYwhKWsIQlLGEJS1jCqoj1+/3H9UOFFX3qr5+hkxxV4uL789WNIwnRxZqCv2KdrguFmlL/CYvB6m849nfwYrp+J8H6ELvwhaWpzmI/f3n/k9Lmhlj2n/8n32gwnR/W434TrHivCcs4N9GVZ0x/9hiVVVaZPRYAnH/jcMF/xnruCOUUKGqZYE6NYKkWVsy6US2jN7KuUR/ZjjJgUSrL0gZjceUNLG6qyijnaal2sH/YICnVFVjVVdB93fZHjkPJoWC0EEcZ30/KminNllJZlnY6uRWyrZ3KCow5/mwEjFhd4sxAjjUDcY5igGPZwPIjhR8U40WcEZ7TiRzlLIw1EibKMcS5ti2Uz0c6kY2cvkMaaSz1Mq4M4+J8yY6rIlxP6tSDrDSj1lIEPHqtZZxY8MdcKD0oss75J2EdPeCwzldIK0HIq4M4SuWHrx8S6YLn670JfD4szjKkSDyl3DylUJg38RTWE2B5SizACQQbZQdt7QAwAiWwwv7lxVBghRKwjldiKRBgr0UGcf9vltibqeSTFeU5y0CJRNKiZisye3qVlU5IwYvHcoiiBJ/AILUSvuCCPKiDY0HMwubhJXyb9Z3PMilJSSRPI451tomM87CqEpusE2ruCt24gEs90CQGxEIWqN9wqg9AbQENFXn4i3VvBuki0tBJJEeoIiinBaCdNvDTr5ijhfCgFSCpDB7iIQdE8fNpSBUR8NuIwgx4NPxLQGMcQ1D1oDQtOVYJR9o5YU9ILeiFaXuULrnZd0fnxKJNFzerq2zXrs1nHkPZVhDj5jHkdGJtyCAbENIUlBkYrY6yUl5jKat0wC5mhUar1gUvq39cqNYEz9KUMYT1eonl+GLiDKRW+36k4au/k7fbdDtJd4zZ2vS+CevNx51v1K81roavdt2447RSGVrj3ofps+nbMu0pZEFx4mRDbyvfm81prx55vk48WJ2N6YZzGTzvmY4OnrG+n/8gC/5GukFVIpFIXln+ABvjRcDaSB9rAAAAAElFTkSuQmCC',
};
function magMarkSrc(h) { return MAG_MARK_PNG[h.k] || ''; }
const MAG_MARK_IMG = {};
function magMarkPreload() {
  MAG_HARAKAT.forEach(h => {
    if (MAG_MARK_IMG[h.k]) return;
    const im = new Image();
    im.src = magMarkSrc(h);
    MAG_MARK_IMG[h.k] = im;
  });
}
/* the picture as a board object: tinted for the board background, saved with the board */
function magMarkData(h) {
  return new Promise(resolve => {
    const dark = (typeof isDarkBg === 'function' && typeof BD !== 'undefined' && BD.bg && isDarkBg(BD.bg));
    const colour = dark ? '#ffffff' : '#12304a';
    const paint = (im) => {
      const S = 300;
      const cv = document.createElement('canvas');
      cv.width = S; cv.height = S;
      const c = cv.getContext('2d');
      if (im && im.naturalWidth) {
        const side = Math.min(im.naturalWidth, im.naturalHeight);
        c.drawImage(im, (im.naturalWidth - side) / 2, (im.naturalHeight - side) / 2, side, side, 0, 0, S, S);
        c.globalCompositeOperation = 'source-in';
        c.fillStyle = colour;
        c.fillRect(0, 0, S, S);
      } else {
        c.font = '200px "Amiri Quran","Amiri",serif'; c.fillStyle = colour;
        c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(h.ch, S / 2, S * 0.62);
      }
      resolve(cv.toDataURL('image/png'));
    };
    const im = MAG_MARK_IMG[h.k] || (MAG_MARK_IMG[h.k] = new Image());
    if (im.complete && im.naturalWidth) return paint(im);
    im.addEventListener('load', () => paint(im), { once: true });
    im.addEventListener('error', () => paint(null), { once: true });
    if (!im.src) im.src = magMarkSrc(h);
  });
}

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
    im.src = magMarkSrc(h);
    im.alt = h.name;
    b.append(im, magEl('span', 'mag-mkname', h.name));
    b.addEventListener('click', async () => magPlace(await magMarkData(h), 132));
    marks.append(b);
  });
  magMarkPreload();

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
.mag-mark{flex-direction:column;gap:0;min-height:82px;height:auto;padding:4px 2px 3px;overflow:visible}
.mag-mark img{width:58px;height:58px;object-fit:contain;display:block}
.mag-mkname{font-size:9.5px;color:#41525c;font-weight:700;line-height:1.1;white-space:nowrap}
.mag-marks{flex-wrap:nowrap;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;gap:6px;padding-bottom:4px;scrollbar-width:thin}
.mag-marks .mag-mark{flex:0 0 auto;width:66px}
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
