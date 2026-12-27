'use strict';
/* Tabarak whiteboard — tap a word in a book and see its meaning.
   Works on the text layer pdf.js already builds for every page, so it needs nothing new
   from his books. A scanned page has no text layer, and then it says so instead of guessing.
   Two sources, both queried from the browser:
     · a one-word translation for the tap itself (about 0.1 KB),
     · the dictionary senses only if he asks for more (about 5 KB), so a tap costs almost
       nothing on mobile data and the heavy lookup is his choice.
   Nothing is invented: if a source returns nothing, the card says so. */

const TR = { pop: null, lastWord: '', cacheKey: 'tr:cache:v1' };

function trEl(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

/* Arabic letters, with the harakat stripped for the lookup but kept on screen */
const TR_MARKS = /[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g;
function trNorm(w) { return (w || '').replace(TR_MARKS, '').replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').trim(); }

/* his own words, remembered on the device so a repeat tap costs no data at all */
function trStore() {
  try { return JSON.parse(localStorage.getItem('tr:words:v1') || '{}'); } catch (e) { return {}; }
}
function trSave(word, val) {
  try {
    const c = trStore();
    c[word] = val;
    const keys = Object.keys(c);
    if (keys.length > 500) delete c[keys[0]];
    localStorage.setItem('tr:words:v1', JSON.stringify(c));
  } catch (e) { }
}

/* the word under the finger, from the page's own text layer */
function trWordAt(x, y) {
  let node = null, off = 0;
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(x, y);
    if (p) { node = p.offsetNode; off = p.offset; }
  } else if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    if (r) { node = r.startContainer; off = r.startOffset; }
  }
  if (!node || node.nodeType !== 3) {
    /* a tap can land between two spans: fall back to the element under it */
    const el = document.elementFromPoint(x, y);
    if (el && el.closest && el.closest('.textLayer')) {
      const t = (el.textContent || '').trim();
      if (t) return { word: t.split(/\s+/)[0], el: el.closest('.textLayer') };
    }
    return null;
  }
  const text = node.textContent || '';
  const isWordChar = (c) => /[\u0621-\u064A\u0660-\u0669\u064B-\u0652\u0670\u06D6-\u06ED]/.test(c);
  let a = off, b = off;
  while (a > 0 && isWordChar(text[a - 1])) a--;
  while (b < text.length && isWordChar(text[b])) b++;
  const word = text.slice(a, b).trim();
  if (!word) return null;
  return { word, el: node.parentElement && node.parentElement.closest ? node.parentElement.closest('.textLayer') : null };
}

/* the dictionary senses, cleaned of html, only when he taps «معاني أخرى» */
async function trSenses(word) {
  /* the dictionary lists the bare word, so try it as written and then without the
     definite article */
  const tries = [word];
  const bare = word.replace(/^ال/, '');
  if (bare && bare !== word) tries.push(bare);
  for (const w of tries) {
    try {
      const r = await fetch('https://en.wiktionary.org/api/rest_v1/page/definition/' + encodeURIComponent(w) + '?redirect=true');
      if (!r.ok) continue;
      const j = await r.json();
      const block = (j.ar && j.ar[0]) || (j.en && j.en[0]) || null;
      if (!block || !block.definitions) continue;
      const list = block.definitions
        .map(d => String(d.definition || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim())
        .filter(s => s && s.length < 220)
        .slice(0, 4);
      if (list.length) return list;
    } catch (e) { }
  }
  return [];
}

function trClose() { if (TR.pop) { TR.pop.remove(); TR.pop = null; } }

function trShow(x, y, word) {
  trClose();
  const host = document.getElementById('docView') || document.body;
  const pop = trEl('div', 'tr-pop');
  const head = trEl('div', 'tr-head');
  head.append(trEl('b', 'tr-word', word));
  const x2 = trEl('button', 'tr-x', '✕');
  x2.type = 'button';
  x2.addEventListener('click', trClose);
  head.append(x2);
  const body = trEl('div', 'tr-body', '…');
  pop.append(head, body);
  host.append(pop);

  const hr = host.getBoundingClientRect();
  const w = Math.min(320, hr.width - 16);
  pop.style.width = w + 'px';
  pop.style.left = Math.round(Math.min(Math.max(8, x - hr.left - w / 2), hr.width - w - 8)) + 'px';
  pop.style.top = Math.round(Math.min(y - hr.top + 14, hr.height - 150)) + 'px';
  TR.pop = pop;

  const key = trNorm(word);
  const cache = trStore();
  const render = (mt, dict) => {
    body.textContent = '';
    if (mt) body.append(trEl('div', 'tr-main', mt));
    /* drop a sense that just repeats the gloss, so the card never says «God» twice */
    const trN = s => String(s || '').toLowerCase().replace(/\s*·\s*[a-z]+$/, '').replace(/^the /, '').replace(/[\u064B-\u0652]/g, '').trim();
    const mainN = trN(mt);
    const seenN = new Set();
    const extra = (dict || []).filter(s => {
      const head = trN(s);
      if (!head || head === mainN || seenN.has(head)) return false;
      seenN.add(head);
      return true;
    }).slice(0, 4);
    if (extra.length) {
      const ul = trEl('ul', 'tr-list tr-dict');
      extra.forEach(s => ul.append(trEl('li', '', s)));
      body.append(ul);
    }
    if (!mt && (!dict || !dict.length)) body.append(trEl('div', 'tr-main', 'مفيش ترجمة متاحة للكلمة دي · No translation found'));
    body.append(trEl('div', 'tr-note', 'ترجمة آلية · machine translation — check it'));
  };

  if (cache[key] && cache[key].mt !== undefined) { render(cache[key].mt, cache[key].dict); trMore(pop, body, word, key); return; }

  body.textContent = '…';
  trLookup(word).then(res => {
    if (!TR.pop) return;
    trSave(key, res);
    render(res.mt, res.dict);
    trMore(pop, body, word, key);
  }).catch(e => {
    if (!TR.pop) return;
    body.textContent = '';
    body.append(trEl('div', 'tr-main', 'مش قادر أوصل للترجمة دلوقتي · Could not reach the translation service'));
  });
}

/* one small request per tap: the plain gloss plus, when the word is a dictionary form,
   its listed meanings. About 0.1-0.5 KB. */
async function trLookup(word) {
  const q = encodeURIComponent(word);
  const url = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&dt=bd&q=' + q;
  const r = await fetch(url);
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  let mt = '';
  if (Array.isArray(j) && Array.isArray(j[0])) {
    mt = j[0].map(seg => (seg && seg[0]) || '').join('').trim();
  }
  const dict = [];
  if (Array.isArray(j) && Array.isArray(j[1])) {
    j[1].forEach(grp => {
      if (!grp || !Array.isArray(grp[1])) return;
      const pos = String(grp[0] || '').toLowerCase();
      grp[1].slice(0, 4).forEach(t => { if (t) dict.push(t + (pos ? ' · ' + pos : '')); });
    });
  }
  return { mt, dict: dict.slice(0, 6) };
}

/* the second, heavier lookup stays behind a button so a tap costs almost no data */
function trMore(pop, body, word, key) {
  if (!body || body.querySelector('.tr-more')) return;
  const b = trEl('button', 'tr-more', 'معاني أخرى · More meanings');
  b.type = 'button';
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.textContent = '…';
    try {
      const list = await trSenses(word);
      b.remove();
      if (!list.length) { body.append(trEl('div', 'tr-none', 'مفيش معاني تانية في القاموس · No further senses found')); return; }
      const ul = trEl('ul', 'tr-list');
      list.forEach(s => ul.append(trEl('li', '', s)));
      body.append(ul);
    } catch (e) {
      b.disabled = false;
      b.textContent = 'معاني أخرى · More meanings';
    }
  });
  body.append(b);
}

/* ---------------- wiring into the book viewer ---------------- */
/* One tap handler for both kinds of pointer: on a phone the board cancels the pointer
   stream when it takes over the touch, so 'pointerup' alone never arrives — 'touchend'
   does. Both go through the same guard, with a short window so one tap is not counted twice. */
let trDown = null, trLastTap = 0;

function trTapAt(x, y, target) {
  const now = Date.now();
  if (now - trLastTap < 400) return;
  const d = (typeof S !== 'undefined' && S) ? S.doc : null;
  if (!d || d.kind !== 'pdf') return;
  if (d.tool && d.tool !== 'select') return;                 /* pen / area / eraser keep working */
  if (target && target.closest && target.closest('.tr-pop')) return;
  if (!document.querySelector('#docView .textLayer')) return;
  const hit = trWordAt(x, y);
  if (!hit || !hit.word || hit.word.length < 2) return;
  trLastTap = now;
  trShow(x, y, hit.word);
}

window.addEventListener('pointerdown', (e) => {
  trDown = { x: e.clientX, y: e.clientY };
  if (TR.pop && !(e.target && e.target.closest && e.target.closest('.tr-pop'))) trClose();
}, true);

window.addEventListener('pointerup', (e) => {
  const d0 = trDown; trDown = null;
  if (!d0) return;
  if (Math.abs(e.clientX - d0.x) > 14 || Math.abs(e.clientY - d0.y) > 14) return;
  trTapAt(e.clientX, e.clientY, e.target);
}, true);

window.addEventListener('touchend', (e) => {
  const t = e.changedTouches && e.changedTouches[0];
  if (!t) return;
  trTapAt(t.clientX, t.clientY, e.target);
}, true);

/* ---------------- styles ---------------- */
(function () {
  if (document.getElementById('trCSS')) return;
  const css = document.createElement('style');
  css.id = 'trCSS';
  css.textContent = `
.tr-pop{position:absolute;z-index:40;background:#fff;border:1px solid #dcd7c9;border-radius:14px;
  box-shadow:0 16px 40px #00000038;overflow:hidden;font-family:inherit}
.tr-head{display:flex;align-items:center;justify-content:space-between;gap:8px;background:#12304a;color:#fff;
  padding:9px 11px}
.tr-word{font-size:16px;font-weight:800;direction:rtl}
.tr-x{border:0;background:#ffffff26;color:#fff;border-radius:8px;width:26px;height:26px;font-size:12px}
.tr-body{padding:11px 12px 12px;direction:rtl}
.tr-main{font-size:17px;font-weight:800;color:#12304a;line-height:1.45;direction:ltr;text-align:right;unicode-bidi:plaintext}
.tr-more{margin-top:9px;border:1px solid #dcd7c9;background:#fdfcf8;color:#12304a;border-radius:9px;
  padding:8px 11px;font-size:12.5px;font-weight:700;font-family:inherit}
.tr-more:disabled{opacity:.6}
.tr-list{margin:9px 0 0;padding-inline-start:16px;direction:ltr;text-align:left}
.tr-list li{font-size:12.5px;color:#41525c;line-height:1.5;margin-bottom:5px}
.tr-none{margin-top:8px;font-size:12px;color:#6b7780}
.tr-note{margin-top:9px;font-size:10.5px;color:#8a949b;line-height:1.4}
.tr-dict{margin-top:7px;padding-inline-start:15px}
@media (max-width:520px){.tr-main{font-size:16px}}
`;
  document.head.append(css);
})();
