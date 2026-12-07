'use strict';
/* Tabarak Academy Whiteboard — teaching tools: name wheel, sound effects, student points */

/* ---------------- sound effects (WebAudio, no files needed) ---------------- */
const SFX = (() => {
  let ac = null;
  const ctx = () => (ac = ac || new (window.AudioContext || window.webkitAudioContext)());
  function noise(dur, filterFreq, gain, when = 0, type = 'bandpass') {
    const c = ctx(), t = c.currentTime + when;
    const buf = c.createBuffer(1, c.sampleRate * dur, c.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(); src.buffer = buf;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = filterFreq; f.Q.value = 1;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(c.destination); src.start(t); src.stop(t + dur);
  }
  function tone(freq, dur, gain, when = 0, type = 'sine') {
    const c = ctx(), t = c.currentTime + when;
    const o = c.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
  return {
    applause() { for (let i = 0; i < 40; i++) noise(0.07, 900 + Math.random() * 1800, 0.25, Math.random() * 1.6); },
    correct() { tone(660, 0.18, 0.3, 0); tone(880, 0.3, 0.3, 0.14); tone(1320, 0.4, 0.2, 0.28); },
    wrong() { tone(220, 0.35, 0.3, 0, 'sawtooth'); tone(185, 0.5, 0.3, 0.18, 'sawtooth'); },
    drum() { for (let i = 0; i < 24; i++) noise(0.05, 220, 0.4, i * 0.055, 'lowpass'); tone(120, 0.5, 0.5, 1.35, 'sine'); },
    fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.28, 0.3, i * 0.16, 'triangle')); tone(1046, 0.7, 0.3, 0.68, 'triangle'); },
  };
})();

function soundsModal() {
  const ov = el('div', { class: 'modalbk' });
  const btn = (label, fn) => el('button', { class: 'sfxbtn', onclick: fn }, label);
  const box = el('div', { class: 'modal' },
    el('h3', { text: '🔊 مؤثرات صوتية · Sound effects' }),
    el('div', { class: 'sfxgrid' },
      btn('👏 تصفيق', SFX.applause), btn('✅ إجابة صحيحة', SFX.correct),
      btn('❌ إجابة خاطئة', SFX.wrong), btn('🥁 طبلة', SFX.drum), btn('🎉 فوز', SFX.fanfare)),
    el('div', { class: 'row' }, el('button', { class: 'btn alt', text: 'Close · إغلاق', onclick: () => ov.remove() })));
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* ---------------- name wheel ---------------- */
async function wheelModal() {
  let names = (await DB.get('wheel-names')) || [];
  const ov = el('div', { class: 'modalbk' });
  const cv = el('canvas', { width: 340, height: 340, class: 'wheelcv' });
  const ta = el('textarea', { rows: 4, style: 'width:100%', placeholder: 'اكتب كل اسم في سطر…\nOne name per line' });
  ta.value = names.join('\n');
  const result = el('div', { class: 'wheelresult' });
  let angle = 0, spinning = false;
  const COLORS = ['#1fa6d8', '#d62828', '#1b8a3a', '#f2a900', '#8e44ad', '#ff7ab8', '#1565c0', '#0e9f8a'];
  function draw() {
    const c = cv.getContext('2d'); const n = names.length;
    c.clearRect(0, 0, 340, 340);
    if (!n) { c.fillStyle = '#999'; c.font = '15px sans-serif'; c.textAlign = 'center'; c.fillText('Add names to spin', 170, 175); return; }
    const cx = 170, cy = 170, R = 160, step = Math.PI * 2 / n;
    for (let i = 0; i < n; i++) {
      c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, angle + i * step, angle + (i + 1) * step); c.closePath();
      c.fillStyle = COLORS[i % COLORS.length]; c.fill();
      c.save(); c.translate(cx, cy); c.rotate(angle + (i + 0.5) * step);
      c.fillStyle = '#fff'; c.font = 'bold 15px "Segoe UI","Amiri",sans-serif'; c.textAlign = 'right';
      let nm = names[i]; if (nm.length > 16) nm = nm.slice(0, 15) + '…';
      c.fillText(nm, R - 12, 6); c.restore();
    }
    // pointer
    c.fillStyle = '#12304a'; c.beginPath(); c.moveTo(cx, 4); c.lineTo(cx - 12, 26); c.lineTo(cx + 12, 26); c.closePath(); c.fill();
    c.beginPath(); c.arc(cx, cy, 16, 0, 7); c.fillStyle = '#12304a'; c.fill();
  }
  function readNames() {
    names = ta.value.split('\n').map(s => s.trim()).filter(Boolean);
    DB.set('wheel-names', names); draw();
  }
  function spin() {
    if (spinning) return; readNames(); if (names.length < 2) { toast('Add at least two names'); return; }
    spinning = true; result.textContent = '';
    const turns = 5 + Math.random() * 3, dur = 4200, a0 = angle, target = angle + turns * Math.PI * 2;
    const t0 = performance.now(); SFX.drum();
    const tick = (t) => {
      const k = Math.min(1, (t - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
      angle = a0 + (target - a0) * ease; draw();
      if (k < 1) requestAnimationFrame(tick);
      else {
        spinning = false;
        const n = names.length, step = Math.PI * 2 / n;
        let a = ((-Math.PI / 2 - angle) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
        const win = names[Math.floor(a / step) % n];
        result.textContent = '🎉 ' + win; SFX.fanfare();
      }
    };
    requestAnimationFrame(tick);
  }
  const box = el('div', { class: 'modal' },
    el('h3', { text: '🎡 عجلة الأسماء · Name wheel' }),
    cv, result,
    el('div', { class: 'row' },
      el('button', { class: 'btn', text: '🎡 Spin · لف', onclick: spin }),
      el('button', { class: 'btn alt sm', text: 'Save names · حفظ الأسماء', onclick: () => { readNames(); toast('Names saved'); } }),
      el('button', { class: 'btn alt sm', text: 'Close', onclick: () => { readNames(); ov.remove(); } })),
    ta);
  ov.append(box); document.body.append(ov); draw();
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* ---------------- student profiles & points ---------------- */
async function getStudents() {
  if (window.TA_SYNC && TA_SYNC.ready) { try { return await TA_SYNC.get(); } catch (e) { toast('تعذر تحميل الطلاب من حسابك — هنعرض المحفوظ على الجهاز', 4000); } }
  return (await DB.get('students')) || [];
}
async function saveStudents(list) {
  if (window.TA_SYNC && TA_SYNC.ready) { try { await TA_SYNC.save(list); } catch (e) { toast('تعذر الحفظ في حسابك — اتأكد من الإنترنت', 4000); } }
  await DB.set('students', list);
}

async function studentsModal() {
  let students = await getStudents();
  const ov = el('div', { class: 'modalbk' });
  const box = el('div', { class: 'modal wide' });
  const body = el('div', {});
  box.append(el('h3', { text: '🧑‍🎓 الطلاب · Students & points' }), body);
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });

  async function list() {
    students = await getStudents();
    body.textContent = '';
    if (!students.length) body.append(el('p', { class: 'note', text: 'No students yet. Add your first student below.' }));
    const sorted = students.slice().sort((a, b) => (b.score || 0) - (a.score || 0));
    sorted.forEach(st => {
      body.append(el('div', { class: 'sturow' },
        el('button', { class: 'stuname', title: 'Open profile', onclick: () => profile(st.id) },
          el('b', { text: st.name }), el('span', { class: 'stuscore', text: (st.score || 0) + ' ⭐' })),
        el('button', {
          class: 'bobjx', title: 'Remove student', onclick: async () => {
            if (!confirm('Remove "' + st.name + '" and their points?')) return;
            students = students.filter(x => x.id !== st.id); await saveStudents(students); list();
          }
        }, '✕')));
      });
    const nameIn = el('input', { type: 'text', placeholder: 'اسم الطالب · student name', style: 'flex:1' });
    body.append(el('div', { class: 'row' }, nameIn,
      el('button', {
        class: 'btn sm', text: '＋ Add · إضافة', onclick: async () => {
          const n = nameIn.value.trim(); if (!n) return;
          students.push({ id: uid(), name: n, score: 0, log: [] }); await saveStudents(students); nameIn.value = ''; list();
        }
      })),
      el('div', { class: 'row' }, el('button', { class: 'btn alt sm', text: 'Close · إغلاق', onclick: () => ov.remove() })));
  }

  async function profile(id) {
    students = await getStudents();
    const st = students.find(x => x.id === id); if (!st) return list();
    body.textContent = '';
    const ptsIn = el('input', { type: 'number', min: 1, value: 1, style: 'width:90px' });
    const noteIn = el('input', { type: 'text', placeholder: 'سبب النقاط (اختياري) · reason (optional)', style: 'flex:1' });
    const scoreEl = el('div', { class: 'stubig', text: (st.score || 0) + ' ⭐' });
    const logEl = el('div', { class: 'stulog' });
    (st.log || []).slice().reverse().forEach(en => {
      const d = new Date(en.ts);
      logEl.append(el('div', { class: 'stulogrow' },
        el('span', { text: '+' + en.pts + ' ⭐' + (en.note ? ' — ' + en.note : '') }),
        el('small', { class: 'muted', text: d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })));
    });
    body.append(
      el('div', { class: 'row' }, el('button', { class: 'btn alt sm', text: '← كل الطلاب', onclick: list }), el('h3', { text: st.name, style: 'margin:0' })),
      scoreEl,
      el('div', { class: 'row' }, el('label', { text: 'نقاط · points' }), ptsIn, noteIn,
        el('button', {
          class: 'btn sm', text: 'أضف · Add', onclick: async () => {
            const p = parseInt(ptsIn.value, 10); if (!(p > 0)) { toast('Type how many points'); return; }
            st.score = (st.score || 0) + p;
            (st.log = st.log || []).push({ ts: Date.now(), pts: p, note: noteIn.value.trim() });
            await saveStudents(students); SFX.correct(); profile(id);
          }
        })),
      (st.log && st.log.length ? el('h4', { text: 'آخر النقاط · history', style: 'margin:10px 0 2px' }) : el('span')),
      logEl);
  }
  list();
}

/* ---------------- lesson recording (board canvas + microphone) ---------------- */
const REC = { mr: null, chunks: [], raf: 0, mic: null, ac: null };
function recordModal() {
  const ov = el('div', { class: 'modalbk' });
  const status = el('p', { class: 'note', text: 'Records the whiteboard drawing and your voice into a video file on this device.' });
  const startB = el('button', { class: 'btn', text: '⏺ ابدأ التسجيل · Start' });
  const stopB = el('button', { class: 'btn alt', text: '⏹ إيقاف وحفظ · Stop & save', disabled: '' });
  startB.onclick = async () => {
    if (!window.BD || !BD.inkCv || S.view !== 'board') { toast('Open the whiteboard first'); return; }
    const r = BD.stage.getBoundingClientRect();
    const cv = el('canvas', { width: Math.round(r.width * 2), height: Math.round(r.height * 2) });
    const cx = cv.getContext('2d');
    const draw = () => {
      cx.fillStyle = BOARD_BG[BD.bg]; cx.fillRect(0, 0, cv.width, cv.height);
      cx.drawImage(BD.bgCv, 0, 0, cv.width, cv.height); cx.drawImage(BD.inkCv, 0, 0, cv.width, cv.height);
      REC.raf = requestAnimationFrame(draw);
    };
    draw();
    const stream = cv.captureStream(30);
    try {
      REC.mic = await navigator.mediaDevices.getUserMedia({ audio: true });
      REC.ac = new (window.AudioContext || window.webkitAudioContext)();
      const dest = REC.ac.createMediaStreamDestination();
      REC.ac.createMediaStreamSource(REC.mic).connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
    } catch (e) { toast('Microphone not allowed — recording picture only'); }
    REC.chunks = [];
    try { REC.mr = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9' }); }
    catch (e) { REC.mr = new MediaRecorder(stream); }
    REC.mr.ondataavailable = (e) => { if (e.data && e.data.size) REC.chunks.push(e.data); };
    REC.mr.onstop = () => {
      cancelAnimationFrame(REC.raf);
      if (REC.mic) REC.mic.getTracks().forEach(t => t.stop());
      if (REC.ac) REC.ac.close().catch(() => { });
      const blob = new Blob(REC.chunks, { type: 'video/webm' });
      const a = el('a', { download: 'tabarak-lesson-' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + '.webm', href: URL.createObjectURL(blob) });
      document.body.append(a); a.click(); a.remove();
      status.textContent = 'Saved the video to Downloads.';
      startB.removeAttribute('disabled'); stopB.setAttribute('disabled', '');
    };
    REC.mr.start(500);
    status.textContent = '🔴 Recording… draw and talk. Tap Stop when done.';
    startB.setAttribute('disabled', ''); stopB.removeAttribute('disabled');
  };
  stopB.onclick = () => { if (REC.mr && REC.mr.state !== 'inactive') REC.mr.stop(); };
  const box = el('div', { class: 'modal' },
    el('h3', { text: '🎥 تسجيل الدرس · Record lesson' }), status,
    el('div', { class: 'row' }, startB, stopB, el('button', { class: 'btn alt sm', text: 'Close', onclick: () => { if (REC.mr && REC.mr.state !== 'inactive') REC.mr.stop(); ov.remove(); } })));
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* ---------------- X-O game ---------------- */
function xoModal() {
  const ov = el('div', { class: 'modalbk' });
  let board = Array(9).fill(''), turn = 'X', over = false;
  const status = el('div', { class: 'wheelresult', text: 'دور X' });
  const cells = [];
  const WINS = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  function check() {
    for (const [a, b, c] of WINS) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
    return board.every(x => x) ? 'tie' : '';
  }
  const grid = el('div', { class: 'xogrid' });
  for (let i = 0; i < 9; i++) {
    const c = el('button', { class: 'xocell', onclick: () => {
      if (over || board[i]) return;
      board[i] = turn; c.textContent = turn; c.classList.add(turn === 'X' ? 'x' : 'o');
      const w = check();
      if (w) { over = true; status.textContent = w === 'tie' ? 'تعادل! Draw' : '🎉 فاز ' + w + ' !'; if (w !== 'tie') SFX.fanfare(); }
      else { turn = turn === 'X' ? 'O' : 'X'; status.textContent = 'دور ' + turn; }
    } }, '');
    cells.push(c); grid.append(c);
  }
  const box = el('div', { class: 'modal' },
    el('h3', { text: '❌⭕ إكس أو · X-O' }), status, grid,
    el('div', { class: 'row' },
      el('button', { class: 'btn sm', text: 'من جديد · Restart', onclick: () => { board = Array(9).fill(''); turn = 'X'; over = false; status.textContent = 'دور X'; cells.forEach(c => { c.textContent = ''; c.classList.remove('x', 'o'); }); } }),
      el('button', { class: 'btn alt sm', text: 'Close', onclick: () => ov.remove() })));
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* ---------------- memory matching (Arabic letters) ---------------- */
function memoryModal() {
  const ov = el('div', { class: 'modalbk' });
  const LETTERS = ['أ', 'ب', 'ت', 'ث', 'ج', 'ح', 'خ', 'د'];
  let deck = [], open = [], matched = 0, tries = 0, lock = false;
  const status = el('div', { class: 'wheelresult', text: 'قلّب كرتين متشابهتين' });
  const grid = el('div', { class: 'memgrid' });
  function build() {
    deck = LETTERS.concat(LETTERS).map((ch, i) => ({ ch, id: i })).sort(() => Math.random() - 0.5);
    open = []; matched = 0; tries = 0; lock = false; grid.textContent = '';
    status.textContent = 'قلّب كرتين متشابهتين';
    deck.forEach(card => {
      const b = el('button', { class: 'memcard', onclick: () => {
        if (lock || b.classList.contains('open') || b.classList.contains('done')) return;
        b.textContent = card.ch; b.classList.add('open'); open.push({ b, card });
        if (open.length === 2) {
          tries++; lock = true;
          if (open[0].card.ch === open[1].card.ch) {
            open.forEach(x => x.b.classList.add('done')); matched++; SFX.correct(); open = []; lock = false;
            status.textContent = 'أحسنت! ' + matched + ' / ' + LETTERS.length;
            if (matched === LETTERS.length) { status.textContent = '🎉 خلصت الكل في ' + tries + ' محاولة!'; SFX.applause(); }
          } else {
            setTimeout(() => { open.forEach(x => { x.b.textContent = ''; x.b.classList.remove('open'); }); open = []; lock = false; }, 800);
          }
        }
      } }, '');
      grid.append(b);
    });
  }
  const box = el('div', { class: 'modal' },
    el('h3', { text: '🎴 ذاكرة الحروف · Letter memory' }), status, grid,
    el('div', { class: 'row' },
      el('button', { class: 'btn sm', text: 'من جديد · Restart', onclick: build }),
      el('button', { class: 'btn alt sm', text: 'Close', onclick: () => ov.remove() })));
  ov.append(box); document.body.append(ov); build();
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) ov.remove(); });
}

/* wire the side-panel buttons (added in index.html) */
document.addEventListener('DOMContentLoaded', () => {
  const w = document.getElementById('btnWheel'); if (w) w.onclick = wheelModal;
  const s = document.getElementById('btnSounds'); if (s) s.onclick = soundsModal;
  const st = document.getElementById('btnStudents'); if (st) st.onclick = studentsModal;
  const rc = document.getElementById('btnRecord'); if (rc) rc.onclick = recordModal;
  const xo = document.getElementById('btnXO'); if (xo) xo.onclick = xoModal;
  const mm = document.getElementById('btnMemory'); if (mm) mm.onclick = memoryModal;
});
/* ---------------- quick applause button: sound + short confetti ---------------- */
function fxConfetti(ms) {
  ms = ms || 1000;
  if (document.getElementById('fxLayer')) return;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var cv = document.createElement('canvas');
  cv.id = 'fxLayer';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  var ctx = cv.getContext('2d');
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  function fit() { cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr); }
  fit();
  var COL = ['#1fa6d8', '#12304a', '#e6b34a', '#7bbf8a', '#d98c8c', '#8f9bd1'];
  var N = reduce ? 0 : Math.min(110, Math.max(40, Math.round(innerWidth * innerHeight / 13000)));
  var P = [], i;
  for (i = 0; i < N; i++) {
    P.push({
      x: Math.random() * innerWidth,
      y: -20 - Math.random() * innerHeight * 0.4,
      vx: (Math.random() - 0.5) * 40,
      vy: 240 + Math.random() * 220,
      r: 4 + Math.random() * 6,
      rot: Math.random() * Math.PI,
      vr: (Math.random() - 0.5) * 5,
      c: COL[i % COL.length],
      shape: i % 3
    });
  }
  var t0 = performance.now(), raf = 0, done = false;
  function cleanup() {
    if (done) return; done = true;
    cancelAnimationFrame(raf);
    var c = document.getElementById('fxLayer'); if (c) c.remove();
  }
  function frame(t) {
    var el = t - t0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    var fade = el > ms - 300 ? Math.max(0, (ms - el) / 300) : 1;
    ctx.globalAlpha = fade * 0.9;
    for (var k = 0; k < P.length; k++) {
      var p = P[k];
      p.vy += 14 / 60;
      p.x += p.vx / 60; p.y += p.vy / 60; p.rot += p.vr / 60;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
      if (p.shape === 1) { ctx.beginPath(); ctx.arc(0, 0, p.r * 0.7, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === 2) { ctx.beginPath(); ctx.moveTo(0, -p.r); ctx.lineTo(p.r, p.r * 0.8); ctx.lineTo(-p.r, p.r * 0.8); ctx.closePath(); ctx.fill(); }
      else ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * 1.4);
      ctx.restore();
    }
    if (el < ms) raf = requestAnimationFrame(frame);
    else cleanup();
  }
  raf = requestAnimationFrame(frame);
  setTimeout(cleanup, ms + 500);
}
(function () {
  var b = document.getElementById('btnApplause');
  if (!b) return;
  b.addEventListener('click', function (e) {
    e.preventDefault();
    try { SFX.applause(); } catch (err) { }
    try { fxConfetti(); } catch (err) { }
  });
})();
