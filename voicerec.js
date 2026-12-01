'use strict';
/* Tabarak Whiteboard — student voice recorder.
   The student reads, records their voice, and plays it back to compare with the reciter.
   Recordings stay in this page's memory only — nothing is saved or uploaded. */
const VREC = {
  map: new Map(), active: null, player: null,
  stopActive() { if (VREC.active) { const a = VREC.active; VREC.active = null; a.stop(); } },
  stopPlayer() { if (VREC.player) { try { VREC.player.pause(); } catch (e) { } VREC.player = null; } }
};

function voiceRecBtn(key) {
  const wrap = el('span', { class: 'vrec' });
  let mr = null, stream = null, chunks = [], tick = 0;

  function fmt(sec) { return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }

  function idle() {
    VREC.stopPlayer();
    wrap.textContent = '';
    const url = VREC.map.get(key);
    wrap.append(el('button', {
      class: 'vrecbtn', title: 'سجّل صوت الطالب وهو بيقرأ', text: url ? '🎤 سجّل تاني' : '🎤 سجّل',
      onclick: (e) => { e.stopPropagation(); start(); }
    }));
    if (url) {
      const play = el('button', { class: 'vrecbtn', title: 'اسمع التسجيل بتاعك', text: '▶ اسمع صوتك' });
      play.onclick = (e) => {
        e.stopPropagation();
        if (VREC.player && !VREC.player.paused) { VREC.stopPlayer(); idle(); return; }
        VREC.stopPlayer();
        const a = new Audio(url); VREC.player = a;
        a.onended = () => { if (VREC.player === a) VREC.player = null; idle(); };
        a.onerror = () => { toast('تعذر تشغيل التسجيل', 2500); idle(); };
        a.play().then(() => { play.textContent = '⏸ وقّف'; }).catch(() => { if (VREC.player === a) VREC.player = null; idle(); });
      };
      wrap.append(play);
    }
  }

  function recordingUI() {
    wrap.textContent = '';
    const t0 = Date.now();
    const time = el('span', { class: 'vrectime', text: '0:00' });
    tick = setInterval(() => { time.textContent = fmt(Math.floor((Date.now() - t0) / 1000)); }, 500);
    wrap.append(el('span', { text: '🔴' }),
      el('button', { class: 'vrecbtn rec', text: '⏹ وقّف', onclick: (e) => { e.stopPropagation(); finish(); } }),
      time);
  }

  async function start() {
    if (VREC.active) { toast('في تسجيل شغال — وقّفه الأول ⏹', 3000); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('المتصفح ده مش بيدعم التسجيل', 3500); return; }
    VREC.stopPlayer();
    let s;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch (err) {
      if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) toast('المتصفح محتاج إذن المايك 🎤 لما يسألك اختار «سماح / Allow»', 5000);
      else if (err && err.name === 'NotFoundError') toast('مفيش مايك متاح على الجهاز ده', 3500);
      else toast('التسجيل مش شغال دلوقتي — جرّب تاني', 3500);
      return;
    }
    stream = s; chunks = [];
    let opt;
    for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']) {
      if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) { opt = { mimeType: m }; break; }
    }
    try { mr = opt ? new MediaRecorder(s, opt) : new MediaRecorder(s); }
    catch (e) { s.getTracks().forEach(t => t.stop()); stream = null; toast('التسجيل مش مدعوم على المتصفح ده', 3500); return; }
    const mine = { stop: finish };
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      clearInterval(tick);
      if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
      const old = VREC.map.get(key); if (old) URL.revokeObjectURL(old);
      if (chunks.length) VREC.map.set(key, URL.createObjectURL(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })));
      if (VREC.active === mine) VREC.active = null;
      if (document.contains(wrap)) idle();
    };
    VREC.active = mine;
    mr.start(500);
    recordingUI();
  }

  function finish() { if (mr && mr.state !== 'inactive') { try { mr.stop(); } catch (e) { } } }

  idle();
  return wrap;
}
window.voiceRecBtn = voiceRecBtn;

/* Big recorder from the side panel: record the student reading anything on screen or from a book. */
function voiceRecModal() {
  const ov = el('div', { class: 'modalbk' });
  const close = () => { VREC.stopActive(); ov.remove(); };
  const box = el('div', { class: 'modal' },
    el('h3', { text: '🎤 تسجيل صوت الطالب' }),
    el('p', { class: 'note', text: 'الطالب يقرأ من الشاشة أو من الكتاب وإنت تسجّل صوته، وبعدين تسمعوه مع بعض. التسجيل بيفضل جوه الصفحة دي بس — مش بيتحفظ ولا بيترفع لمكان.' }),
    el('div', { class: 'row', style: 'margin:10px 0' }, voiceRecBtn('free')),
    el('div', { class: 'row' }, el('button', { class: 'btn alt', text: 'إغلاق · Close', onclick: close })));
  ov.append(box); document.body.append(ov);
  ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
}

document.addEventListener('DOMContentLoaded', () => {
  const v = document.getElementById('btnVoice'); if (v) v.onclick = voiceRecModal;
});
