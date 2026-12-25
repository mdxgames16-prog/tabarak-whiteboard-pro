'use strict';
/* Tabarak live lesson — shared pieces used by the teacher board (live.js) and the
   student page (live-student.js): session codes and the child-facing tools
   (countdown timer, repetition counter, scoreboard, traffic light, dice). */

const CT_ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function ctNewCode(n) {
  n = n || 8;
  let s = '';
  try {
    const a = new Uint32Array(n); crypto.getRandomValues(a);
    for (let i = 0; i < n; i++) s += CT_ALPHA[a[i] % CT_ALPHA.length];
  } catch (e) {
    for (let i = 0; i < n; i++) s += CT_ALPHA[Math.floor(Math.random() * CT_ALPHA.length)];
  }
  return s;
}
function ctCleanCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 8); }

function ctDefaultState() {
  return {
    t: { left: 0, run: 0 },                                  // timer: seconds left, ms it was started (0 = stopped)
    r: { n: 0 },                                             // repetition counter
    sc: { a: 0, b: 0, na: 'الفريق أ', nb: 'الفريق ب' },      // scoreboard
    l: 'off',                                                // traffic light: off | red | amber | green
    d: { v: 0, at: 0 },                                      // dice
    show: { timer: 1, rep: 1, score: 1, light: 1, dice: 1 }, // which tools are shown
  };
}
function ctMerge(base, patch) {
  const out = base;
  if (!patch || typeof patch !== 'object') return out;
  ['t', 'r', 'sc', 'd', 'show'].forEach(k => { if (patch[k] && typeof patch[k] === 'object') out[k] = Object.assign({}, out[k], patch[k]); });
  if (typeof patch.l === 'string') out.l = patch.l;
  return out;
}

function ctEl(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function ctBtn(cls, txt, fn) {
  const b = ctEl('button', 'ct-btn ' + (cls || ''), txt);
  b.type = 'button';
  if (fn) b.addEventListener('click', fn);
  return b;
}

/* small built-in beep so the student page needs no sound library */
const CT_BEEP = (function () {
  let ac = null;
  return function beep(kind) {
    if (window.CT_QUIET) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime;
      const tone = (f, d, g, at, type) => {
        const o = ac.createOscillator(), gn = ac.createGain();
        o.type = type || 'sine'; o.frequency.value = f;
        gn.gain.setValueAtTime(0.0001, t + at);
        gn.gain.exponentialRampToValueAtTime(g, t + at + 0.02);
        gn.gain.exponentialRampToValueAtTime(0.0001, t + at + d);
        o.connect(gn); gn.connect(ac.destination); o.start(t + at); o.stop(t + at + d + 0.05);
      };
      if (kind === 'end') { tone(880, 0.25, 0.35, 0); tone(880, 0.25, 0.35, 0.35); tone(660, 0.5, 0.35, 0.7); }
      else if (kind === 'dice') { tone(520, 0.06, 0.2, 0, 'square'); tone(760, 0.08, 0.2, 0.07, 'square'); }
      else if (kind === 'tap') { tone(660, 0.08, 0.2, 0, 'triangle'); }
      else { tone(520, 0.12, 0.25, 0); }
    } catch (e) { /* silence is fine */ }
  };
})();

/* ------------------------------------------------------------------ *
 *  ctMount(layer, opts)
 *    layer     element that holds the tool cards (it is made a flex wrap box)
 *    opts.editable   true on the teacher's screen, false on the student's
 *    opts.state      starting state
 *    opts.onchange   called with the whole state whenever the teacher changes it
 *    opts.sound      false to keep the student's screen quiet until he taps
 *  returns { apply(state), state(), destroy(), show(id, on) }
 * ------------------------------------------------------------------ */
function ctMount(layer, opts) {
  opts = opts || {};
  const st = ctDefaultState();
  const editable = !!opts.editable;
  const sound = opts.sound !== false;
  const cards = {};
  const timers = [];

  layer.classList.add('ct-layer');

  function emit() { if (editable && typeof opts.onchange === 'function') opts.onchange(st); }

  function card(id, title, cls) {
    const c = ctEl('div', 'ct-card ' + (cls || ''));
    c.dataset.ct = id;
    const head = ctEl('div', 'ct-head');
    const grip = ctEl('span', 'ct-grip', '⠿');
    const tt = ctEl('span', 'ct-title', title);
    head.append(grip, tt);
    const body = ctEl('div', 'ct-body');
    c.append(head, body);
    layer.append(c);

    let pos = null;
    try { pos = JSON.parse(localStorage.getItem('ct_pos_' + id) || 'null'); } catch (e) { pos = null; }
    if (pos && typeof pos.x === 'number') {
      c.style.position = 'absolute'; c.style.left = pos.x + 'px'; c.style.top = pos.y + 'px';
    }
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.ct-btn')) return;
      e.preventDefault();
      try { head.setPointerCapture(e.pointerId); } catch (err) { }
      const lr = layer.getBoundingClientRect(), r = c.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => {
        let x = ev.clientX - lr.left - ox, y = ev.clientY - lr.top - oy;
        x = Math.max(0, Math.min(Math.max(0, lr.width - 60), x));
        y = Math.max(0, Math.min(Math.max(0, lr.height - 40), y));
        c.style.position = 'absolute'; c.style.left = x + 'px'; c.style.top = y + 'px';
        c.style.zIndex = 5;
      };
      const up = () => {
        head.removeEventListener('pointermove', mv);
        head.removeEventListener('pointerup', up);
        head.removeEventListener('pointercancel', up);
        try { localStorage.setItem('ct_pos_' + id, JSON.stringify({ x: parseInt(c.style.left, 10) || 0, y: parseInt(c.style.top, 10) || 0 })); } catch (e) { }
      };
      head.addEventListener('pointermove', mv);
      head.addEventListener('pointerup', up);
      head.addEventListener('pointercancel', up);
    });
    cards[id] = { el: c, body };
    return cards[id];
  }

  /* ---------------- timer ---------------- */
  const T = card('timer', '⏱ الوقت');
  const tBig = ctEl('div', 'ct-big ct-mono', '0:00');
  const tRow1 = ctEl('div', 'ct-row');
  const tRow2 = ctEl('div', 'ct-row');
  const tStart = ctBtn('ct-main', '▶ ابدأ', () => {
    if (st.t.run) { st.t.left = Math.max(0, Math.round(tLeft())); st.t.run = 0; }
    else { st.t.run = Date.now(); if (st.t.left <= 0) st.t.left = 60; }
    paintTimer(); emit();
  });
  tRow1.append(tStart, ctBtn('', '↺', () => { st.t.left = 0; st.t.run = 0; paintTimer(); emit(); }));
  tRow2.append(
    ctBtn('', '− دقيقة', () => { st.t.left = Math.max(0, Math.round(tLeft()) - 60); if (st.t.run) st.t.run = Date.now(); paintTimer(); emit(); }),
    ctBtn('', '+ دقيقة', () => { st.t.left = Math.round(tLeft()) + 60; if (st.t.run) st.t.run = Date.now(); paintTimer(); emit(); }));
  T.body.append(tBig, tRow1, tRow2);
  if (!editable) { tRow1.remove(); tRow2.remove(); }

  function tLeft() {
    if (!st.t.run) return st.t.left;
    return st.t.left - (Date.now() - st.t.run) / 1000;
  }
  function fmt(sec) {
    sec = Math.max(0, Math.ceil(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function paintTimer() {
    const left = tLeft();
    tBig.textContent = fmt(left);
    tBig.classList.toggle('ct-warn', left > 0 && left <= 10);
    tBig.classList.toggle('ct-over', st.t.run === 0 && st.t.left === 0 && T.el.dataset.started === '1');
    tStart.textContent = st.t.run ? '⏸ وقف' : '▶ ابدأ';
    if (st.t.run && left <= 0) {
      st.t.left = 0; st.t.run = 0; T.el.dataset.started = '1';
      tBig.textContent = '0:00';
      tStart.textContent = '▶ ابدأ';
      if (sound) CT_BEEP('end');
      emit();
    }
  }
  timers.push(setInterval(paintTimer, 250));

  /* ---------------- repetition counter ---------------- */
  const R = card('rep', '🔁 التكرار');
  const rBig = ctEl('div', 'ct-big', '0');
  const rRow = ctEl('div', 'ct-row');
  rRow.append(
    ctBtn('', '−', () => { st.r.n = Math.max(0, st.r.n - 1); rBig.textContent = st.r.n; emit(); }),
    ctBtn('ct-main ct-plus', '+', () => { st.r.n++; rBig.textContent = st.r.n; if (sound) CT_BEEP('tap'); emit(); }),
    ctBtn('', '↺', () => { st.r.n = 0; rBig.textContent = '0'; emit(); }));
  R.body.append(rBig, rRow);
  if (!editable) { rRow.remove(); rBig.classList.add('ct-tapbig'); }

  /* ---------------- scoreboard ---------------- */
  const S = card('score', '🏆 النقاط');
  const sRows = ctEl('div', 'ct-score');
  const sEls = {};
  ['a', 'b'].forEach((k) => {
    const row = ctEl('div', 'ct-srow');
    let nameEl;
    if (editable) {
      nameEl = ctEl('input', 'ct-sname');
      nameEl.value = st.sc['n' + k];
      nameEl.addEventListener('input', () => { st.sc['n' + k] = nameEl.value; emit(); });
    } else {
      nameEl = ctEl('span', 'ct-sname');
      nameEl.textContent = st.sc['n' + k];
    }
    const val = ctEl('span', 'ct-sval', '0');
    const row2 = ctEl('div', 'ct-sbtns');
    const plus = ctBtn('ct-main', '+1', () => { st.sc[k]++; val.textContent = st.sc[k]; if (sound) CT_BEEP('tap'); emit(); });
    const minus = ctBtn('', '−1', () => { st.sc[k]--; val.textContent = st.sc[k]; emit(); });
    row2.append(plus, minus);
    row.append(nameEl, val);
    const wrap = ctEl('div', 'ct-swrap');
    wrap.append(row, row2);
    sRows.append(wrap);
    sEls[k] = { nameEl, val, row2 };
  });
  S.body.append(sRows);
  if (!editable) Object.keys(sEls).forEach(k => sEls[k].row2.remove());

  /* ---------------- traffic light ---------------- */
  const L = card('light', '🚦 الإشارة', 'ct-lightcard');
  const lBox = ctEl('div', 'ct-light');
  const lamps = {};
  ['red', 'amber', 'green'].forEach((c) => {
    const b = ctEl('button', 'ct-lamp ct-' + c);
    b.type = 'button';
    b.title = c;
    if (editable) b.addEventListener('click', () => {
      st.l = st.l === c ? 'off' : c;
      paintLight(); if (sound) CT_BEEP('tap'); emit();
    });
    else b.disabled = true;
    lamps[c] = b; lBox.append(b);
  });
  L.body.append(lBox);
  function paintLight() { Object.keys(lamps).forEach(c => lamps[c].classList.toggle('on', st.l === c)); }

  /* ---------------- dice ---------------- */
  const D = card('dice', '🎲 النرد');
  const dBig = ctEl('div', 'ct-die', '🎲');
  const dRoll = ctBtn('ct-main', 'ارمِ', roll);
  D.body.append(dBig, dRoll);
  if (!editable) dRoll.remove();
  let rolling = 0;
  function roll() {
    if (rolling) return;
    rolling = setInterval(() => {
      dBig.textContent = String(1 + Math.floor(Math.random() * 6));
      if (sound) CT_BEEP('dice');
    }, 90);
    setTimeout(() => {
      clearInterval(rolling); rolling = 0;
      st.d = { v: 1 + Math.floor(Math.random() * 6), at: Date.now() };
      dBig.textContent = String(st.d.v);
      if (sound) CT_BEEP('correct');
      emit();
    }, 720);
  }
  let lastDiceAt = 0;
  function paintDice(animate) {
    if (!st.d.v) { dBig.textContent = '🎲'; return; }
    if (animate && st.d.at && st.d.at !== lastDiceAt) {
      lastDiceAt = st.d.at;
      let n = 0;
      const iv = setInterval(() => {
        dBig.textContent = String(1 + Math.floor(Math.random() * 6));
        if (++n > 8) { clearInterval(iv); dBig.textContent = String(st.d.v); if (sound) CT_BEEP('correct'); }
      }, 80);
    } else {
      dBig.textContent = String(st.d.v);
    }
  }

  function paintAll(animate) {
    paintTimer(); rBig.textContent = st.r.n;
    sEls.a.val.textContent = st.sc.a; sEls.b.val.textContent = st.sc.b;
    if (sEls.a.nameEl.value !== undefined && sEls.a.nameEl.tagName === 'INPUT' && document.activeElement !== sEls.a.nameEl) sEls.a.nameEl.value = st.sc.na;
    if (sEls.b.nameEl.tagName === 'INPUT' && document.activeElement !== sEls.b.nameEl) sEls.b.nameEl.value = st.sc.nb;
    if (sEls.a.nameEl.tagName !== 'INPUT') { sEls.a.nameEl.textContent = st.sc.na; sEls.b.nameEl.textContent = st.sc.nb; }
    paintLight(); paintDice(animate);
    Object.keys(cards).forEach(k => { cards[k].el.hidden = !st.show[k]; });
  }
  paintAll(false);

  return {
    state() { return st; },
    apply(next, animate) { ctMerge(st, next || {}); paintAll(animate !== false); },
    show(id, on) { st.show[id] = on ? 1 : 0; cards[id].el.hidden = !on; },
    destroy() { timers.forEach(clearInterval); if (rolling) clearInterval(rolling); layer.textContent = ''; layer.classList.remove('ct-layer'); },
  };
}

/* stroke drawing shared by both sides (same look as the board pen) */
function ctDrawStroke(ctx, s, k, ox, oy) {
  if (!s || !s.p || !s.p.length) return;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = s.c || '#111'; ctx.fillStyle = s.c || '#111';
  ctx.lineWidth = Math.max(0.6, (s.w || 4) * k);
  ctx.beginPath();
  const P = s.p;
  if (P.length <= 2) {
    ctx.arc((P[0] - ox) * k, (P[1] - oy) * k, Math.max(0.5, ctx.lineWidth / 2), 0, 7);
    ctx.fill(); ctx.restore(); return;
  }
  ctx.moveTo((P[0] - ox) * k, (P[1] - oy) * k);
  for (let i = 2; i < P.length - 2; i += 2) {
    const mx = (P[i] + P[i + 2]) / 2, my = (P[i + 1] + P[i + 3]) / 2;
    ctx.quadraticCurveTo((P[i] - ox) * k, (P[i + 1] - oy) * k, (mx - ox) * k, (my - oy) * k);
  }
  ctx.lineTo((P[P.length - 2] - ox) * k, (P[P.length - 1] - oy) * k);
  ctx.stroke(); ctx.restore();
}
