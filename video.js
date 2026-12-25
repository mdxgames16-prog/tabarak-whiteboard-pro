'use strict';
/* Tabarak whiteboard — lesson video (phase 5).
   Records the board, the teacher's voice and an optional small camera window into one
   file on the device. Nothing is uploaded anywhere: the file is saved on his phone or
   laptop and he sends it to the students himself. */

const VID = {
  on: false, cv: null, stream: null, rec: null, chunks: [], mic: null, camStream: null,
  camEl: null, tick: 0, timer: 0, busy: false, t0: 0, withCam: false, panel: null,
  blob: null, url: '', name: '', pill: null, fps: 10, scale: 1
};

function vidEl(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function vidMmss(ms) { const s = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
function vidSize(b) { return b > 1048576 ? (b / 1048576).toFixed(1) + ' ميجا' : Math.max(1, Math.round(b / 1024)) + ' كيلو'; }
function vidSupported() {
  return !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}
function vidMime() {
  const list = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm;codecs=vp8', 'video/webm'];
  for (const m of list) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { } }
  return '';
}

/* ---------------- the panel ---------------- */
function vidClose() { if (VID.panel) { VID.panel.remove(); VID.panel = null; } }

function vidPanel() {
  if (VID.on) return;
  if (VID.panel) { vidClose(); return; }
  const host = document.getElementById('boardView');
  if (!host) return;
  const p = vidEl('div', 'vid-sheet');
  const head = vidEl('div', 'vid-head');
  head.append(vidEl('b', '', 'فيديو الدرس · Lesson video'));
  const x = vidEl('button', 'vid-x', '✕');
  x.type = 'button';
  x.addEventListener('click', vidClose);
  head.append(x);
  const body = vidEl('div', 'vid-body');
  p.append(head, body);
  host.append(p);
  VID.panel = p;
  requestAnimationFrame(() => p.classList.add('in'));
  vidPanelBody(body);
}

function vidPanelBody(body) {
  body.textContent = '';
  if (VID.blob) { vidResult(body); return; }

  body.append(vidEl('p', 'vid-note', 'بيسجّل السبورة وصوتك في فيديو واحد. الفيديو بيتحفظ على جهازك، ومفيش حاجة بتترفع على النت.'));

  const camRow = vidEl('label', 'vid-switch');
  const cam = document.createElement('input');
  cam.type = 'checkbox';
  cam.checked = VID.withCam;
  cam.addEventListener('change', () => { VID.withCam = cam.checked; });
  camRow.append(cam, vidEl('span', 'vid-sw', 'كاميرا صغيرة · Camera window'));
  body.append(camRow);

  const go = vidEl('button', 'vid-go', '● ابدأ التسجيل');
  go.type = 'button';
  go.addEventListener('click', () => { vidStart(); });
  body.append(go);

  if (!vidSupported()) {
    body.append(vidEl('p', 'vid-warn', 'المتصفح ده مش بيدعم التسجيل. جرّب من كروم أو سفاري.'));
    go.disabled = true;
  }
  body.append(vidEl('p', 'vid-hint', 'لو الميكروفون طلب إذن، اضغط «اسمح» عشان صوته يتسجل.'));
}

function vidResult(body) {
  const card = vidEl('div', 'vid-done');
  card.append(vidEl('b', '', 'الفيديو جاهز ✓'));
  card.append(vidEl('small', '', VID.name + ' · ' + vidSize(VID.blob.size)));
  const dl = vidEl('button', 'vid-go', '⬇ نزّل الفيديو');
  dl.type = 'button';
  dl.addEventListener('click', vidDownload);
  card.append(dl);
  if (navigator.canShare && navigator.canShare({ files: [new File([VID.blob], VID.name, { type: VID.blob.type })] })) {
    const sh = vidEl('button', 'vid-alt', '📤 شارك الفيديو');
    sh.type = 'button';
    sh.addEventListener('click', async () => {
      try {
        const f = new File([VID.blob], VID.name, { type: VID.blob.type });
        await navigator.share({ files: [f], title: 'درس تبارك' });
      } catch (e) { }
    });
    card.append(sh);
  }
  const again = vidEl('button', 'vid-alt', '🎥 سجّل تاني');
  again.type = 'button';
  again.addEventListener('click', () => { vidReset(); vidPanelBody(body); });
  card.append(again);
  body.append(card);
}

/* ---------------- recording ---------------- */
async function vidStart() {
  if (VID.on) return;
  if (!BD.stage || !BD.inkCv) { toast('افتح السبورة الأول'); return; }
  if (!vidSupported()) { toast('المتصفح مش بيدعم التسجيل'); return; }
  if (typeof liveCapture !== 'function') { toast('السبورة لسه بتفتح — جرّب تاني'); return; }

  VID.chunks = []; VID.blob = null; VID.name = '';
  if (VID.url) { try { URL.revokeObjectURL(VID.url); } catch (e) { } VID.url = ''; }

  /* the canvas everything is drawn into, and recorded from */
  const sr = BD.stage.getBoundingClientRect();
  VID.scale = Math.max(1, Math.min(2, 900 / Math.max(1, sr.width)));
  const cv = document.createElement('canvas');
  cv.width = Math.round((sr.width || 390) * VID.scale);
  cv.height = Math.round((sr.height || 520) * VID.scale);
  VID.cv = cv;

  /* his voice */
  try {
    VID.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) { VID.mic = null; }

  /* optional camera window */
  if (VID.withCam) {
    try {
      VID.camStream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: 'user' } });
      const v = document.createElement('video');
      v.autoplay = true; v.muted = true; v.playsInline = true;
      v.srcObject = VID.camStream;
      v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0';
      document.body.append(v);
      VID.camEl = v;
      await new Promise(res => { if (v.readyState >= 2) return res(); v.onloadeddata = () => res(); setTimeout(res, 2500); });
    } catch (e) { VID.camStream = null; VID.camEl = null; toast('الكاميرا مش متاحة — هنسجّل السبورة والصوت', 4000); }
  }

  if (!VID.mic && !VID.camStream) toast('من غير صوت: الميكروفون مش متاح', 4500);

  /* one frame first, so the video never starts black */
  await vidFrame();

  const stream = VID.cv.captureStream(VID.fps);
  if (VID.mic) VID.mic.getAudioTracks().forEach(t => { try { stream.addTrack(t); } catch (e) { } });
  const mime = vidMime();
  try {
    VID.rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 2200000 } : undefined);
  } catch (e) {
    toast('مش قادر أبدأ التسجيل: ' + (e.message || e), 5000);
    vidCleanup(); return;
  }
  VID.rec.ondataavailable = e => { if (e.data && e.data.size) VID.chunks.push(e.data); };
  VID.rec.onstop = vidFinish;
  VID.rec.start(1000);

  VID.on = true; VID.busy = false; VID.t0 = Date.now();
  VID.timer = setInterval(vidFrame, Math.round(1000 / VID.fps));
  VID.tick = setInterval(vidTick, 500);
  vidClose();
  vidPill();
  toast('بدأ التسجيل — ارسم واتكلم عادي', 3000);
}

async function vidFrame() {
  if (!VID.on || VID.busy || !VID.cv) return;
  VID.busy = true;
  try {
    await liveCapture(VID.cv, VID.scale);
    vidDrawCam();
  } catch (e) { }
  VID.busy = false;
}

function vidDrawCam() {
  const v = VID.camEl, ctx = VID.cv && VID.cv.getContext('2d');
  if (!v || !ctx || !v.videoWidth) return;
  const W = VID.cv.width, H = VID.cv.height;
  const w = Math.round(W * 0.24), h = Math.round(w * v.videoHeight / v.videoWidth);
  const x = Math.round(W - w - W * 0.03), y = H - h - H * 0.03;
  const r = Math.round(w * 0.12);
  ctx.save();
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); }
  ctx.closePath();
  ctx.fillStyle = '#000'; ctx.fill();
  ctx.clip();
  try { ctx.drawImage(v, x, y, w, h); } catch (e) { }
  ctx.restore();
  ctx.save();
  ctx.lineWidth = Math.max(2, W * 0.006);
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); }
  ctx.stroke();
  ctx.restore();
}

function vidTick() {
  const el = VID.pill && VID.pill.querySelector('.vid-time');
  if (el) el.textContent = vidMmss(Date.now() - VID.t0);
}

function vidPill() {
  const host = document.getElementById('boardView') || document.body;
  const p = vidEl('div', 'vid-pill');
  const dot = vidEl('span', 'vid-dot');
  const t = vidEl('span', 'vid-time', '00:00');
  const b = vidEl('button', 'vid-stop', 'إيقاف');
  b.type = 'button';
  b.addEventListener('click', vidStop);
  p.append(dot, t, b);
  host.append(p);
  VID.pill = p;
}

function vidStop() {
  if (!VID.on) return;
  clearInterval(VID.timer); clearInterval(VID.tick);
  VID.timer = 0; VID.tick = 0;
  try { if (VID.rec && VID.rec.state !== 'inactive') VID.rec.stop(); } catch (e) { vidCleanup(); }
  if (VID.pill) { VID.pill.remove(); VID.pill = null; }
}

function vidFinish() {
  const dur = Date.now() - VID.t0;
  const type = (VID.rec && VID.rec.mimeType) || 'video/webm';
  VID.blob = new Blob(VID.chunks, { type });
  VID.chunks = [];
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  /* iPhone Safari records MP4 rather than WebM: keep the extension honest so the file
     opens in the phone's own video player and in WhatsApp */
  const ext = /mp4|quicktime|mpeg/i.test(type) ? '.mp4' : '.webm';
  VID.name = 'tabarak-lesson-' + d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) +
    '-' + pad(d.getHours()) + pad(d.getMinutes()) + ext;
  vidCleanup();
  if (VID.blob.size < 2000) { toast('التسجيل خرج فاضي — جرّب تاني', 4000); VID.blob = null; return; }
  toast('خلص التسجيل (' + vidMmss(dur) + ') ✓', 3500);
  const host = document.getElementById('boardView');
  if (host && !VID.panel) { const p = vidEl('div', 'vid-sheet'); const head = vidEl('div', 'vid-head'); head.append(vidEl('b', '', 'فيديو الدرس · Lesson video')); const x = vidEl('button', 'vid-x', '✕'); x.type = 'button'; x.addEventListener('click', vidClose); head.append(x); const body = vidEl('div', 'vid-body'); p.append(head, body); host.append(p); VID.panel = p; requestAnimationFrame(() => p.classList.add('in')); vidResult(body); }
  else if (VID.panel) { const body = VID.panel.querySelector('.vid-body'); if (body) vidResult(body); }
  vidDownload();
}

function vidDownload() {
  if (!VID.blob) return;
  if (!VID.url) { VID.url = URL.createObjectURL(VID.blob); }
  const a = document.createElement('a');
  a.href = VID.url;
  a.download = VID.name;
  document.body.append(a); a.click();
  setTimeout(() => a.remove(), 3000);
}

function vidReset() {
  VID.blob = null; VID.name = '';
  if (VID.url) { try { URL.revokeObjectURL(VID.url); } catch (e) { } VID.url = ''; }
}

function vidCleanup() {
  VID.on = false;
  if (VID.mic) { try { VID.mic.getTracks().forEach(t => t.stop()); } catch (e) { } VID.mic = null; }
  if (VID.camStream) { try { VID.camStream.getTracks().forEach(t => t.stop()); } catch (e) { } VID.camStream = null; }
  if (VID.camEl) { try { VID.camEl.remove(); } catch (e) { } VID.camEl = null; }
  if (VID.stream) { try { VID.stream.getTracks().forEach(t => t.stop()); } catch (e) { } VID.stream = null; }
  VID.rec = null; VID.cv = null;
}

/* ---------------- toolbar button ---------------- */
function vidInstall() {
  const row = document.querySelector('#boardView .padbar.col .padrow:nth-child(2)');
  if (!row || document.querySelector('[data-vid="rec"]')) return;
  const ref = document.querySelector('[data-lib="pdf"]');
  const b = vidEl('button', 'ptool vid-tool', '🎥 فيديو');
  b.type = 'button';
  b.dataset.vid = 'rec';
  b.title = 'سجّل الدرس فيديو · Record the lesson as a video';
  b.addEventListener('click', vidPanel);
  if (ref && ref.parentNode) ref.parentNode.insertBefore(b, ref.nextSibling);
  else row.append(b);
}

(function () {
  const boot = () => {
    vidInstall();
    const host = document.getElementById('boardView');
    if (host && window.MutationObserver) {
      new MutationObserver(() => { if (!document.querySelector('[data-vid="rec"]')) vidInstall(); })
        .observe(host, { childList: true, subtree: true });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
  setTimeout(boot, 1600);
})();

/* ---------------- styles ---------------- */
(function () {
  if (document.getElementById('vidCSS')) return;
  const css = document.createElement('style');
  css.id = 'vidCSS';
  css.textContent = `
.vid-sheet{position:absolute;left:0;right:0;bottom:0;z-index:14;background:#f7f5ef;border-radius:18px 18px 0 0;
  box-shadow:0 -12px 40px #0000003d;transform:translateY(16px);opacity:0;transition:transform .2s ease,opacity .2s ease;
  max-height:78%;display:flex;flex-direction:column}
.vid-sheet.in{transform:none;opacity:1}
.vid-head{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 14px;background:#12304a;color:#fff;
  border-radius:18px 18px 0 0}
.vid-head b{font-size:15px}
.vid-x{border:0;background:#ffffff22;color:#fff;border-radius:9px;width:32px;height:32px;font-size:14px}
.vid-body{padding:12px 14px 18px;overflow:auto}
.vid-note{margin:0 0 10px;font-size:13px;line-height:1.65;color:#3c4a54}
.vid-switch{display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #dcd7c9;border-radius:12px;
  padding:11px 12px;margin-bottom:10px;font-size:13.5px;color:#12304a;font-weight:700}
.vid-switch input{width:20px;height:20px;accent-color:#1fa6d8;margin:0}
.vid-go{display:block;width:100%;border:0;border-radius:12px;padding:14px;font-size:15px;font-weight:800;font-family:inherit;
  background:#1fa6d8;color:#fff;box-shadow:0 6px 18px #1fa6d840}
.vid-go:disabled{background:#b9c4cb;box-shadow:none}
.vid-alt{display:block;width:100%;border:1px solid #dcd7c9;border-radius:12px;padding:12px;font-size:14px;font-weight:700;
  font-family:inherit;background:#fff;color:#12304a;margin-top:8px}
.vid-hint{margin:9px 0 0;font-size:11.5px;color:#6b7780;line-height:1.6}
.vid-warn{margin:9px 0 0;font-size:12px;color:#d62828}
.vid-done{background:#fff;border:1px solid #c9a44a66;border-radius:14px;padding:13px;display:flex;flex-direction:column;gap:3px}
.vid-done b{font-size:14.5px;color:#12304a}
.vid-done small{font-size:11.5px;color:#6b7780;margin-bottom:9px}
.vid-pill{position:absolute;bottom:108px;left:50%;transform:translateX(-50%);z-index:15;display:flex;align-items:center;gap:8px;
  background:#0b1a27e6;color:#fff;border-radius:999px;padding:6px 8px 6px 12px;box-shadow:0 6px 20px #00000055}
.vid-dot{width:9px;height:9px;border-radius:50%;background:#ff3b30;animation:vidblink 1.1s infinite}
@keyframes vidblink{0%,100%{opacity:1}50%{opacity:.25}}
.vid-time{font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
.vid-stop{border:0;background:#ff3b30;color:#fff;border-radius:999px;padding:5px 12px;font-size:12.5px;font-weight:800;font-family:inherit}
.ptool.vid-tool.on{background:#1fa6d8;border-color:#1fa6d8;color:#fff}
`;
  document.head.append(css);
})();
