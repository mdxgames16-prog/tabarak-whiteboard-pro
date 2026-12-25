'use strict';
/* Tabarak whiteboard — board library (folders, templates, last lesson) and PDF export.
   Saved boards live in this browser's own storage, next to everything else the
   whiteboard keeps. Nothing is uploaded anywhere. */

const LIB = { sheet: null, items: [], filter: '', busy: false };

function libEl(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function libKey(id) { return 'lib:' + id; }

/* ---------------- snapshots ---------------- */
async function libThumb() {
  try {
    if (typeof liveCapture !== 'function') return '';
    const f = await liveCapture();
    if (!f || !f.d) return '';
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = f.d; });
    const cv = document.createElement('canvas');
    const w = 240, h = Math.round(w * img.naturalHeight / img.naturalWidth);
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/jpeg', 0.6);
  } catch (e) { return ''; }
}
function libSnapshot() {
  return {
    pages: JSON.parse(JSON.stringify(BD.pages)),
    bg: BD.bg, pattern: BD.pattern, i: BD.i,
  };
}
function libApply(snap) {
  if (!snap || !snap.pages || !snap.pages.length) return false;
  BD.pages = snap.pages.map(p => ({ strokes: p.strokes || [], objects: (p.objects || []).filter(o => o && o.kind) }));
  BD.i = Math.min(snap.i || 0, BD.pages.length - 1);
  if (window.BOARD_BG && BOARD_BG[snap.bg]) BD.bg = snap.bg;
  if (window.PATTERNS && PATTERNS[snap.pattern]) BD.pattern = snap.pattern;
  BD.hist = []; BD.redo = [];
  if (BD.bgSel) BD.bgSel.value = BD.bg;
  if (BD.patSel) BD.patSel.value = BD.pattern;
  renderBg(); renderObjects(); renderInk(); updPageLbl(); bdSave();
  return true;
}

/* keep a rolling copy so «آخر درس» always exists */
let libLastT = 0;
function libRemember() {
  clearTimeout(libLastT);
  let snap = null;
  try {
    const has = BD.pages.some(p => (p.strokes && p.strokes.length) || (p.objects && p.objects.length));
    if (!has) return;
    snap = libSnapshot();          /* take the copy now: the board may be cleared a moment later */
  } catch (e) { return; }
  libLastT = setTimeout(async () => {
    try { snap.at = Date.now(); await DB.set('last-lesson', snap); } catch (e) { }
  }, 2500);
}

/* ---------------- saved boards ---------------- */
async function libList() {
  const all = await DB.allKv();
  const out = [];
  Object.keys(all).forEach(k => {
    if (k.indexOf('lib:') === 0) out.push(all[k]);
  });
  out.sort((a, b) => (b.at || 0) - (a.at || 0));
  return out;
}
async function libSave() {
  const has = BD.pages.some(p => (p.strokes && p.strokes.length) || (p.objects && p.objects.length));
  if (!has) { toast('السبورة فاضية — ارسم حاجة الأول'); return; }
  const name = prompt('اسم السبورة · Board name:', 'درس ' + new Date().toLocaleDateString('ar-EG'));
  if (name === null) return;
  const folders = [...new Set((await libList()).map(x => x.folder).filter(Boolean))];
  const folder = prompt('الفولدر · Folder (اختياري):', folders[0] || 'دروسي');
  if (folder === null) return;
  toast('بحفظ السبورة…', 3000);
  const thumb = await libThumb();
  const snap = libSnapshot();
  const id = 'b' + Date.now().toString(36);
  await DB.set(libKey(id), {
    id, name: (name || 'سبورة').trim(), folder: (folder || 'دروسي').trim(),
    at: Date.now(), thumb, pages: snap.pages.length, snap,
  });
  toast('اتحفظت في المكتبة ✓');
  libRender();
}
async function libOpen(id) {
  const rec = await DB.get(libKey(id));
  if (!rec || !rec.snap) { toast('مش لاقي السبورة دي'); return; }
  if (!confirm('تفتح «' + rec.name + '»؟ السبورة اللي على الشاشة هتتغيّر.')) return;
  libApply(rec.snap);
  libClose();
  toast('فتحت «' + rec.name + '» ✓');
}
async function libDelete(id) {
  const rec = await DB.get(libKey(id));
  if (!rec) return;
  if (!confirm('تحذف «' + rec.name + '» من المكتبة؟')) return;
  await DB.del(libKey(id));
  libRender();
}

/* ---------------- templates ---------------- */
const LIB_TEMPLATES = [
  { key: 'blank', name: 'سبورة بيضاء', en: 'Blank board', bg: 'white', pattern: 'plain' },
  { key: 'lined', name: 'سطور', en: 'Lined', bg: 'cream', pattern: 'lines' },
  { key: 'grid', name: 'شبكة', en: 'Grid', bg: 'white', pattern: 'grid' },
  { key: 'dark', name: 'سبورة سوداء', en: 'Black board', bg: 'black', pattern: 'plain' },
  { key: 'green', name: 'سبورة خضراء', en: 'Green board', bg: 'green', pattern: 'plain' },
];
async function libTemplate(t) {
  if (!confirm('تبدأ سبورة جديدة («' + t.name + '»)؟ اللي على الشاشة هيتشال — بس هيفضل في «آخر درس».')) return;
  libRemember();
  BD.pages = [{ strokes: [], objects: [] }];
  BD.i = 0; BD.hist = []; BD.redo = [];
  BD.bg = t.bg; BD.pattern = t.pattern;
  if (BD.bgSel) BD.bgSel.value = BD.bg;
  if (BD.patSel) BD.patSel.value = BD.pattern;
  if (isDarkBg(BD.bg)) BD.color = '#ffffff'; else BD.color = '#111111';
  renderBg(); renderObjects(); renderInk(); updPageLbl(); bdSave();
  libClose();
  toast('سبورة جديدة ✓');
}

/* ---------------- PDF (many pages, one file) ---------------- */
async function libPDF() {
  if (LIB.busy) return;
  LIB.busy = true;
  toast('بجهّز الـ PDF…', 6000);
  const wasPage = BD.i;
  try {
    if (typeof presSet === 'function' && window.PRES && PRES.mode) presSet(null);
    const pages = [];
    for (let i = 0; i < BD.pages.length; i++) {
      gotoPage(i);
      await new Promise(r => setTimeout(r, 120));
      const f = await liveCapture();
      if (f && f.d) pages.push(f.d);
    }
    gotoPage(wasPage);
    if (!pages.length) { toast('مفيش صفحات تتصدّر'); LIB.busy = false; return; }
    const blob = await libBuildPDF(pages);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tabarak-board-' + new Date().toISOString().slice(0, 10) + '.pdf';
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('الـ PDF نزل (' + pages.length + ' صفحة) ✓', 4000);
  } catch (e) {
    toast('حصلت مشكلة في الـ PDF: ' + (e.message || e), 5000);
  }
  LIB.busy = false;
}

function libB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function libBuildPDF(dataURLs) {
  const enc = new TextEncoder();
  const parts = [];
  let size = 0;
  const put = (d) => { const b = (typeof d === 'string') ? enc.encode(d) : d; parts.push(b); size += b.length; return size; };
  const offsets = [];              // offsets[objNum] = byte offset
  const obj = (num, body, stream) => {
    offsets[num] = size;
    put(num + ' 0 obj\n' + body + '\n');
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };

  /* every page: one image object + one content object */
  const imgs = [];
  for (let i = 0; i < dataURLs.length; i++) {
    const img = new Image();
/* Tabarak whiteboard — board library (folders, templates, last lesson) and PDF export.
   Saved boards live in this browser's own storage, next to everything else the
   whiteboard keeps. Nothing is uploaded anywhere. */

const LIB = { sheet: null, items: [], filter: '', busy: false };

function libEl(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function libKey(id) { return 'lib:' + id; }

/* ---------------- snapshots ---------------- */
async function libThumb() {
  try {
    if (typeof liveCapture !== 'function') return '';
    const f = await liveCapture();
    if (!f || !f.d) return '';
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = f.d; });
    const cv = document.createElement('canvas');
    const w = 240, h = Math.round(w * img.naturalHeight / img.naturalWidth);
    cv.width = w; cv.height = h;
    cv.getContext('2d').drawImage(img, 0, 0, w, h);
    return cv.toDataURL('image/jpeg', 0.6);
  } catch (e) { return ''; }
}
function libSnapshot() {
  return {
    pages: JSON.parse(JSON.stringify(BD.pages)),
    bg: BD.bg, pattern: BD.pattern, i: BD.i,
  };
}
function libApply(snap) {
  if (!snap || !snap.pages || !snap.pages.length) return false;
  BD.pages = snap.pages.map(p => ({ strokes: p.strokes || [], objects: (p.objects || []).filter(o => o && o.kind) }));
  BD.i = Math.min(snap.i || 0, BD.pages.length - 1);
  if (window.BOARD_BG && BOARD_BG[snap.bg]) BD.bg = snap.bg;
  if (window.PATTERNS && PATTERNS[snap.pattern]) BD.pattern = snap.pattern;
  BD.hist = []; BD.redo = [];
  if (BD.bgSel) BD.bgSel.value = BD.bg;
  if (BD.patSel) BD.patSel.value = BD.pattern;
  renderBg(); renderObjects(); renderInk(); updPageLbl(); bdSave();
  return true;
}

/* keep a rolling copy so «آخر درس» always exists */
let libLastT = 0;
function libRemember() {
  clearTimeout(libLastT);
  let snap = null;
  try {
    const has = BD.pages.some(p => (p.strokes && p.strokes.length) || (p.objects && p.objects.length));
    if (!has) return;
    snap = libSnapshot();          /* take the copy now: the board may be cleared a moment later */
  } catch (e) { return; }
  libLastT = setTimeout(async () => {
    try { snap.at = Date.now(); await DB.set('last-lesson', snap); } catch (e) { }
  }, 2500);
}

/* ---------------- saved boards ---------------- */
async function libList() {
  const all = await DB.allKv();
  const out = [];
  Object.keys(all).forEach(k => {
    if (k.indexOf('lib:') === 0) out.push(all[k]);
  });
  out.sort((a, b) => (b.at || 0) - (a.at || 0));
  return out;
}
/* ---------------- asking inside the sheet, not with a browser popup ---------------- */
function libAsk(msg, okLabel, danger) {
  return new Promise(resolve => {
    const host = LIB.sheet || document.getElementById('boardView') || document.body;
    const wrap = libEl('div', 'lib-ask');
    const card = libEl('div', 'lib-askcard');
    card.append(libEl('p', 'lib-askmsg', msg));
    const row = libEl('div', 'lib-askrow');
    const no = libEl('button', 'lib-askno', 'إلغاء');
    no.type = 'button';
    const yes = libEl('button', 'lib-askyes' + (danger ? ' lib-danger' : ''), okLabel || 'تمام');
    yes.type = 'button';
    const done = v => { wrap.remove(); resolve(v); };
    no.addEventListener('click', () => done(false));
    yes.addEventListener('click', () => done(true));
    wrap.addEventListener('click', e => { if (e.target === wrap) done(false); });
    row.append(no, yes);
    card.append(row);
    wrap.append(card);
    host.append(wrap);
    requestAnimationFrame(() => wrap.classList.add('in'));
  });
}

/* the save form: a name and a folder, typed right in the sheet */
async function libSaveForm() {
  const has = BD.pages.some(p => (p.strokes && p.strokes.length) || (p.objects && p.objects.length));
  if (!has) { toast('السبورة فاضية — ارسم حاجة الأول'); return; }
  LIB.saveForm = true;
  await libRender();
  const inp = LIB.sheet && LIB.sheet.querySelector('#libName');
  if (inp) { try { inp.focus(); inp.select(); } catch (e) { } }
}

async function libSave(name, folder) {
  const has = BD.pages.some(p => (p.strokes && p.strokes.length) || (p.objects && p.objects.length));
  if (!has) { toast('السبورة فاضية — ارسم حاجة الأول'); return; }
  name = (name || '').trim();
  if (!name) { toast('اكتب اسم للسبورة الأول'); return; }
  folder = (folder || '').trim() || 'دروسي';
  try { localStorage.setItem('lib:lastfolder', folder); } catch (e) { }
  LIB.saveForm = false;
  toast('بحفظ السبورة…', 3000);
  const thumb = await libThumb();
  const snap = libSnapshot();
  const id = 'b' + Date.now().toString(36);
  await DB.set(libKey(id), {
    id, name, folder,
    at: Date.now(), thumb, pages: snap.pages.length, snap,
  });
  toast('اتحفظت في المكتبة ✓');
  libRender();
}
function libSaveFormEl(items) {
  const box = libEl('div', 'lib-saveform');
  let lastFolder = '';
  try { lastFolder = localStorage.getItem('lib:lastfolder') || ''; } catch (e) { }
  const folders = [...new Set((items || []).map(i => i.folder).filter(Boolean))];
  const field = (id, label, val, withList) => {
    const l = libEl('label', 'lib-fl', label);
    const i = document.createElement('input');
    i.className = 'lib-in'; i.id = id; i.type = 'text'; i.dir = 'rtl';
    i.value = val;
    if (withList) i.setAttribute('list', 'libFolders');
    l.append(i);
    return l;
  };
  let defName = 'درس جديد';
  try { defName = 'درس ' + new Date().toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }); } catch (e) { }
  box.append(field('libName', 'اسم السبورة · Board name', defName, false));
  box.append(field('libFolder', 'الفولدر · Folder', lastFolder || folders[0] || 'دروسي', true));
  const dl = document.createElement('datalist');
  dl.id = 'libFolders';
  folders.forEach(f => { const o = document.createElement('option'); o.value = f; dl.append(o); });
  box.append(dl);
  const row = libEl('div', 'lib-askrow');
  const no = libEl('button', 'lib-askno', 'إلغاء');
  no.type = 'button';
  const go = libEl('button', 'lib-askyes', 'احفظ');
  go.type = 'button';
  no.addEventListener('click', () => { LIB.saveForm = false; libRender(); });
  go.addEventListener('click', () => {
    libSave(box.querySelector('#libName').value, box.querySelector('#libFolder').value);
  });
  row.append(no, go);
  box.append(row);
  box.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } });
  return box;
}

async function libOpen(id) {
  const rec = await DB.get(libKey(id));
  if (!rec || !rec.snap) { toast('مش لاقي السبورة دي'); return; }
  if (!(await libAsk('تفتح «' + rec.name + '»؟ السبورة اللي على الشاشة هتتغيّر.', 'افتح'))) return;
  libApply(rec.snap);
  libClose();
  toast('فتحت «' + rec.name + '» ✓');
}
async function libDelete(id) {
  const rec = await DB.get(libKey(id));
  if (!rec) return;
  if (!(await libAsk('تحذف «' + rec.name + '» من المكتبة؟ مش هينفع ترجعها.', 'احذف', true))) return;
  await DB.del(libKey(id));
  libRender();
}

/* ---------------- templates ---------------- */
const LIB_TEMPLATES = [
  { key: 'blank', name: 'سبورة بيضاء', en: 'Blank board', bg: 'white', pattern: 'plain' },
  { key: 'lined', name: 'سطور', en: 'Lined', bg: 'cream', pattern: 'lines' },
  { key: 'grid', name: 'شبكة', en: 'Grid', bg: 'white', pattern: 'grid' },
  { key: 'dark', name: 'سبورة سوداء', en: 'Black board', bg: 'black', pattern: 'plain' },
  { key: 'green', name: 'سبورة خضراء', en: 'Green board', bg: 'green', pattern: 'plain' },
];
async function libTemplate(t) {
  if (!(await libAsk('تبدأ سبورة جديدة («' + t.name + '»)؟ اللي على الشاشة هيتشال — بس هيفضل في «آخر درس».', 'ابدأ'))) return;
  libRemember();
  BD.pages = [{ strokes: [], objects: [] }];
  BD.i = 0; BD.hist = []; BD.redo = [];
  BD.bg = t.bg; BD.pattern = t.pattern;
  if (BD.bgSel) BD.bgSel.value = BD.bg;
  if (BD.patSel) BD.patSel.value = BD.pattern;
  if (isDarkBg(BD.bg)) BD.color = '#ffffff'; else BD.color = '#111111';
  renderBg(); renderObjects(); renderInk(); updPageLbl(); bdSave();
  libClose();
  toast('سبورة جديدة ✓');
}

/* ---------------- PDF (many pages, one file) ---------------- */
async function libPDF() {
  if (LIB.busy) return;
  LIB.busy = true;
  toast('بجهّز الـ PDF…', 6000);
  const wasPage = BD.i;
  try {
    if (typeof presSet === 'function' && window.PRES && PRES.mode) presSet(null);
    const pages = [];
    for (let i = 0; i < BD.pages.length; i++) {
      gotoPage(i);
      await new Promise(r => setTimeout(r, 120));
      const f = await liveCapture();
      if (f && f.d) pages.push(f.d);
    }
    gotoPage(wasPage);
    if (!pages.length) { toast('مفيش صفحات تتصدّر'); LIB.busy = false; return; }
    const blob = await libBuildPDF(pages);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tabarak-board-' + new Date().toISOString().slice(0, 10) + '.pdf';
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('الـ PDF نزل (' + pages.length + ' صفحة) ✓', 4000);
  } catch (e) {
    toast('حصلت مشكلة في الـ PDF: ' + (e.message || e), 5000);
  }
  LIB.busy = false;
}

function libB64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function libBuildPDF(dataURLs) {
  const enc = new TextEncoder();
  const parts = [];
  let size = 0;
  const put = (d) => { const b = (typeof d === 'string') ? enc.encode(d) : d; parts.push(b); size += b.length; return size; };
  const offsets = [];              // offsets[objNum] = byte offset
  const obj = (num, body, stream) => {
    offsets[num] = size;
    put(num + ' 0 obj\n' + body + '\n');
    if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
    put('endobj\n');
  };

  /* every page: one image object + one content object */
  const imgs = [];
  for (let i = 0; i < dataURLs.length; i++) {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = dataURLs[i]; });
    imgs.push({ bytes: libB64ToBytes(dataURLs[i].split(',')[1]), w: img.naturalWidth, h: img.naturalHeight });
  }

  const N = imgs.length;
  const pageObj = (i) => 3 + i * 3;
  const contObj = (i) => 4 + i * 3;
  const imgObj = (i) => 5 + i * 3;

  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = [];
  for (let i = 0; i < N; i++) kids.push(pageObj(i) + ' 0 R');
  obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + N + ' >>');

  for (let i = 0; i < N; i++) {
    const im = imgs[i];
    /* the page is exactly the shape of the board, longest side A4, no margins */
    const sc = 842 / Math.max(im.w, im.h);
    const PW = +(im.w * sc).toFixed(2), PH = +(im.h * sc).toFixed(2);
    obj(pageObj(i),
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + PW + ' ' + PH + '] ' +
      '/Resources << /XObject << /Im0 ' + imgObj(i) + ' 0 R >> >> /Contents ' + contObj(i) + ' 0 R >>');
    const content = 'q ' + PW + ' 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
    obj(contObj(i), '<< /Length ' + content.length + ' >>', content);
    offsets[imgObj(i)] = size;
    put(imgObj(i) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + im.w + ' /Height ' + im.h +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.bytes.length + ' >>\nstream\n');
    put(im.bytes);
    put('\nendstream\nendobj\n');
  }

  const xrefAt = size;
  const total = 2 + N * 3 + 1;
  let xref = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let n = 1; n < total; n++) {
    const off = offsets[n] || 0;
    xref += String(off).padStart(10, '0') + ' 00000 n \n';
  }
  put(xref);
  put('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xrefAt + '\n%%EOF\n');
  return new Blob(parts, { type: 'application/pdf' });
}

/* ---------------- the sheet ---------------- */
function libClose() { LIB.saveForm = false; if (LIB.sheet) { LIB.sheet.remove(); LIB.sheet = null; } }
async function libSheet() {
  if (LIB.sheet) { libClose(); return; }
  const host = document.getElementById('boardView');
  if (!host) return;
  const sheet = libEl('div', 'lib-sheet');
  const head = libEl('div', 'lib-head');
  head.append(libEl('b', '', 'مكتبة السبورات · Board library'));
  const x = libEl('button', 'lib-x', '✕');
  x.type = 'button';
  x.addEventListener('click', libClose);
  head.append(x);
  const body = libEl('div', 'lib-body');
  sheet.append(head, body);
  host.append(sheet);
  LIB.sheet = sheet;
  requestAnimationFrame(() => sheet.classList.add('in'));
  libRender();
}

async function libRender() {
  const body = LIB.sheet && LIB.sheet.querySelector('.lib-body');
  if (!body) return;
  body.textContent = '';

  /* templates */
  const tWrap = libEl('div', 'lib-block');
  tWrap.append(libEl('div', 'lib-h', 'قوالب جاهزة · Templates'));
  const tRow = libEl('div', 'lib-tpl');
  LIB_TEMPLATES.forEach(t => {
    const b = libEl('button', 'lib-tplitem lib-bg-' + t.bg + ' lib-pat-' + t.pattern);
    b.type = 'button';
    b.append(libEl('span', 'lib-tplname', t.name), libEl('small', '', t.en));
    b.addEventListener('click', () => libTemplate(t));
    tRow.append(b);
  });
  tWrap.append(tRow);
  body.append(tWrap);

  /* last lesson */
  const last = await DB.get('last-lesson');
  if (last && last.pages) {
    const lw = libEl('div', 'lib-block');
    lw.append(libEl('div', 'lib-h', 'آخر درس · Last lesson'));
    const b = libEl('button', 'lib-last');
    b.type = 'button';
    const when = last.at ? new Date(last.at).toLocaleString('ar-EG') : '';
    b.append(libEl('span', 'lib-lastt', 'افتح آخر درس'), libEl('small', '', when + ' · ' + last.pages.length + ' صفحة'));
    b.addEventListener('click', async () => {
      if (!(await libAsk('ترجع لآخر درس؟ اللي على الشاشة هيتشغيّر.', 'ارجع'))) return;
      libApply(last); libClose(); toast('رجعت لآخر درس ✓');
    });
    lw.append(b);
    body.append(lw);
  }

  /* saved boards */
  const items = await libList();
  const wrap = libEl('div', 'lib-block');
  const hRow = libEl('div', 'lib-hrow');
  hRow.append(libEl('div', 'lib-h', 'سبوري · My boards'));
  if (!LIB.saveForm) {
    const saveB = libEl('button', 'lib-save', '＋ احفظ السبورة');
    saveB.type = 'button';
    saveB.addEventListener('click', libSaveForm);
    hRow.append(saveB);
  }
  wrap.append(hRow);

  if (LIB.saveForm) wrap.append(libSaveFormEl(items));

  if (!items.length) {
    wrap.append(libEl('p', 'lib-empty', 'لسه مفيش سبورات محفوظة. اضغط «احفظ السبورة» عشان تحتفظ باللي على الشاشة وترجعله بعدين.'));
    body.append(wrap);
    return;
  }
  const folders = [...new Set(items.map(i => i.folder || 'دروسي'))];
  if (folders.length > 1) {
    const chips = libEl('div', 'lib-chips');
    const mkChip = (name, label) => {
      const c = libEl('button', 'lib-chip' + (LIB.filter === name ? ' on' : ''), label);
      c.type = 'button';
      c.addEventListener('click', () => { LIB.filter = name; libRender(); });
      return c;
    };
    chips.append(mkChip('', 'الكل'));
    folders.forEach(f => chips.append(mkChip(f, f)));
    wrap.append(chips);
  }
  const grid = libEl('div', 'lib-grid');
  items.filter(i => !LIB.filter || (i.folder || 'دروسي') === LIB.filter).forEach(it => {
    const card = libEl('div', 'lib-card');
    const open = libEl('button', 'lib-open');
    open.type = 'button';
    if (it.thumb) { const im = new Image(); im.src = it.thumb; im.alt = ''; open.append(im); }
    else open.append(libEl('span', 'lib-nothumb', '📄'));
    open.addEventListener('click', () => libOpen(it.id));
    const meta = libEl('div', 'lib-meta');
    meta.append(libEl('b', '', it.name));
    meta.append(libEl('small', '', (it.folder || 'دروسي') + ' · ' + new Date(it.at).toLocaleDateString('ar-EG') + ' · ' + (it.pages || 1) + ' صفحة'));
    const del = libEl('button', 'lib-del', '✕');
    del.type = 'button';
    del.title = 'حذف';
    del.addEventListener('click', (e) => { e.stopPropagation(); libDelete(it.id); });
    card.append(open, meta, del);
    grid.append(card);
  });
  wrap.append(grid);
  body.append(wrap);
}

/* ---------------- toolbar + side panel ---------------- */
function libInstall() {
  /* a PDF button next to the existing PNG export */
  const row = document.querySelector('#boardView .padbar.col .padrow:nth-child(2)');
  if (row && !document.querySelector('[data-lib="pdf"]')) {
    const png = [...row.querySelectorAll('.ptool')].find(b => b.textContent.indexOf('PNG') >= 0);
    const b = libEl('button', 'ptool lib-tool', '📄 PDF');
    b.type = 'button';
    b.dataset.lib = 'pdf';
    b.title = 'صدّر كل الصفحات في ملف PDF واحد · Export all pages as one PDF';
    b.addEventListener('click', libPDF);
    if (png && png.parentNode) png.parentNode.insertBefore(b, png.nextSibling);
    else row.append(b);
  }
  /* a library row in the side panel, right under the live lesson */
  const side = document.getElementById('side');
  if (side && !document.getElementById('btnLibrary')) {
    const ref = document.getElementById('btnLive') || side.firstElementChild;
    const b = libEl('button', 'libitem', '📚 سبوري · My boards');
    b.id = 'btnLibrary';
    b.type = 'button';
    b.innerHTML = '<span>📚</span><div><b>سبوري · My boards</b><small>Library · templates · last lesson</small></div>';
    b.addEventListener('click', () => {
      if (typeof openBoard === 'function' && (!BD.inited || S.view !== 'board')) { openBoard().then(() => setTimeout(libSheet, 350)); }
      else libSheet();
      if (innerWidth < 800) side.classList.add('hide');
    });
    if (ref && ref.parentNode) ref.parentNode.insertBefore(b, ref.nextSibling);
    else side.append(b);
  }
}

(function () {
  const boot = () => {
    libInstall();
    const host = document.getElementById('boardView');
    if (host && window.MutationObserver) {
      new MutationObserver(() => { if (!document.querySelector('[data-lib="pdf"]')) libInstall(); })
        .observe(host, { childList: true, subtree: true });
    }
    /* remember the board while he works */
    setInterval(() => {
      try { if (BD.inited && S.view === 'board') libRemember(); } catch (e) { }
    }, 15000);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1400);
})();

/* ---------------- styles ---------------- */
(function () {
  if (document.getElementById('libCSS')) return;
  const css = document.createElement('style');
  css.id = 'libCSS';
  css.textContent = `
.lib-sheet{position:absolute;left:0;right:0;bottom:0;top:0;z-index:13;background:#f7f5ef;
  border-radius:18px 18px 0 0;box-shadow:0 -12px 40px #0000003d;display:flex;flex-direction:column;
  transform:translateY(16px);opacity:0;transition:transform .2s ease,opacity .2s ease}
.lib-sheet.in{transform:none;opacity:1}
.lib-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;
  background:#12304a;color:#fff;border-radius:18px 18px 0 0;flex:0 0 auto}
.lib-head b{font-size:15px}
.lib-x{border:0;background:#ffffff22;color:#fff;border-radius:9px;width:32px;height:32px;font-size:14px}
.lib-body{flex:1 1 auto;overflow:auto;padding:10px 12px 18px}
.lib-block{margin-bottom:14px}
.lib-h{font-size:12px;color:#6b7780;font-weight:700;letter-spacing:.3px;margin:4px 2px 7px}
.lib-hrow{display:flex;align-items:center;justify-content:space-between;gap:8px}
.lib-save{border:0;background:#1fa6d8;color:#fff;border-radius:10px;padding:9px 13px;font-size:13px;font-weight:700}
.lib-tpl{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px}
.lib-tplitem{flex:0 0 auto;width:104px;height:74px;border:1px solid #dcd7c9;border-radius:12px;
  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#fff;
  box-shadow:0 2px 8px #0000000f;padding:4px}
.lib-tplname{font-size:12.5px;font-weight:700;color:#12304a;text-align:center;line-height:1.2}
.lib-tplitem small{font-size:10px;color:#6b7780}
.lib-bg-white{background:#fff}
.lib-bg-cream{background:#f7f1dc}
.lib-bg-black{background:#15181c;color:#fff}
.lib-bg-black .lib-tplname,.lib-bg-black small{color:#fff}
.lib-bg-green{background:#1f4d3a;color:#fff}
.lib-bg-green .lib-tplname,.lib-bg-green small{color:#fff}
.lib-pat-lines{background-image:repeating-linear-gradient(180deg,transparent 0 11px,#12304a1f 11px 12px)}
.lib-pat-grid{background-image:linear-gradient(#12304a14 1px,transparent 1px),linear-gradient(90deg,#12304a14 1px,transparent 1px);background-size:12px 12px}
.lib-last{display:flex;flex-direction:column;gap:2px;width:100%;text-align:right;background:#fff;
  border:1px solid #c9a44a66;border-radius:12px;padding:11px 13px;box-shadow:0 2px 10px #0000000f}
.lib-lastt{font-size:14px;font-weight:700;color:#12304a}
.lib-last small{font-size:11px;color:#6b7780}
.lib-chips{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}
.lib-chip{border:1px solid #dcd7c9;background:#fff;color:#12304a;border-radius:999px;padding:6px 11px;font-size:12px}
.lib-chip.on{background:#12304a;color:#fff;border-color:#12304a}
.lib-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:9px}
.lib-card{position:relative;background:#fff;border:1px solid #dcd7c9;border-radius:12px;overflow:hidden;
  box-shadow:0 2px 10px #0000000f}
.lib-open{display:block;width:100%;border:0;background:#fff;padding:0}
.lib-open img{display:block;width:100%;height:84px;object-fit:cover;background:#fff}
.lib-nothumb{display:flex;align-items:center;justify-content:center;height:84px;font-size:26px}
.lib-meta{padding:7px 9px 9px;display:flex;flex-direction:column;gap:1px}
.lib-meta b{font-size:12.5px;color:#12304a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lib-meta small{font-size:10.5px;color:#6b7780;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lib-del{position:absolute;top:5px;left:5px;width:22px;height:22px;border-radius:50%;border:0;
  background:#d62828;color:#fff;font-size:11px;opacity:.85}
.lib-empty{font-size:12.5px;color:#6b7780;background:#fff;border:1px dashed #dcd7c9;border-radius:12px;padding:14px;line-height:1.6}
.lib-saveform{background:#fff;border:1px solid #c9a44a80;border-radius:12px;padding:10px 11px 11px;
  box-shadow:0 2px 12px #00000012;display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
.lib-fl{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:#6b7780;letter-spacing:.2px}
.lib-in{border:1px solid #dcd7c9;border-radius:9px;padding:9px 11px;font-size:14px;color:#12304a;
  background:#fbfaf6;font-family:inherit;width:100%;box-sizing:border-box}
.lib-in:focus{outline:2px solid #1fa6d855;border-color:#1fa6d8;background:#fff}
.lib-ask{position:absolute;inset:0;z-index:20;background:#0b1a2766;display:flex;align-items:center;
  justify-content:center;padding:18px;opacity:0;transition:opacity .15s ease}
.lib-ask.in{opacity:1}
.lib-askcard{background:#fff;border-radius:14px;padding:14px 15px 12px;max-width:330px;width:100%;
  box-shadow:0 14px 44px #0000003d;transform:translateY(6px);transition:transform .15s ease}
.lib-ask.in .lib-askcard{transform:none}
.lib-askmsg{margin:0 0 11px;font-size:13.5px;line-height:1.6;color:#12304a}
.lib-askrow{display:flex;gap:8px;justify-content:flex-start}
.lib-askno,.lib-askyes{border:0;border-radius:10px;padding:10px 15px;font-size:13px;font-weight:700;font-family:inherit}
.lib-askno{background:#eef0f2;color:#41525c}
.lib-askyes{background:#1fa6d8;color:#fff}
.lib-askyes.lib-danger{background:#d62828}
.ptool.lib-tool.on{background:#1fa6d8;border-color:#1fa6d8;color:#fff}
@media (max-width:520px){.lib-tplitem{width:92px;height:68px}.lib-grid{grid-template-columns:repeat(auto-fill,minmax(118px,1fr))}}
`;
  document.head.append(css);
})();
