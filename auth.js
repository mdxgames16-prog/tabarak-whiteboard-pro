'use strict';
/* Teacher accounts (Pro copy): Firebase Auth (email+password) + Firestore sync.
   The teacher stays signed in on this device until he chooses to log out.
   Data layout: teachers/{uid} = { name, students:[...], updated } — each teacher can
   only read/write his own document (enforced by Firestore security rules). */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth, setPersistence, browserLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, updateProfile, signOut } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyA1kIpuNgIs5DBPC-9jwnXhtRjoDKTSzp4',
  authDomain: 'tabarak-academy.firebaseapp.com',
  projectId: 'tabarak-academy',
  storageBucket: 'tabarak-academy.firebasestorage.app',
  messagingSenderId: '411598285045',
  appId: '1:411598285045:web:382a220bc2ea6e50bb3dbc',
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const fs = getFirestore(app);
setPersistence(auth, browserLocalPersistence).catch(() => { });

const $id = (x) => document.getElementById(x);
const errAr = (code) => ({
  'auth/invalid-credential': 'البريد أو كلمة السر غلط', 'auth/wrong-password': 'كلمة السر غلط',
  'auth/user-not-found': 'مفيش حساب بالبريد ده — اعمل حساب جديد', 'auth/email-already-in-use': 'الحساب ده موجود — سجّل دخولك',
  'auth/weak-password': 'كلمة السر لازم تكون ٦ حروف أو أرقام على الأقل', 'auth/invalid-email': 'البريد الإلكتروني مش صحيح',
  'auth/too-many-requests': 'محاولات كتير — استنى دقيقة وحاول تاني', 'auth/network-request-failed': 'مفيش إنترنت دلوقتي',
}[code] || 'حصل خطأ: ' + code);

/* students sync seam used by tools.js */
window.TA_SYNC = {
  ready: false, uid: null, name: '',
  async get() { const d = await getDoc(doc(fs, 'teachers', this.uid)); return (d.exists() && Array.isArray(d.data().students)) ? d.data().students : []; },
  async save(list) { await setDoc(doc(fs, 'teachers', this.uid), { name: this.name, students: list, updated: Date.now() }, { merge: true }); },
};

function readOldAppStudents() {
  /* one-time import from the frozen copy's storage on the same device */
  return new Promise((res) => {
    let r; try { r = indexedDB.open('tabarak-whiteboard', 1); } catch (e) { return res([]); }
    r.onupgradeneeded = () => { try { r.result.createObjectStore('files', { keyPath: 'id' }); r.result.createObjectStore('kv'); } catch (e) { } };
    r.onsuccess = () => {
      const db = r.result; if (!db.objectStoreNames.contains('kv')) return res([]);
      try { const q = db.transaction('kv', 'readonly').objectStore('kv').get('students'); q.onsuccess = () => res(Array.isArray(q.result) ? q.result : []); q.onerror = () => res([]); }
      catch (e) { res([]); }
    };
    r.onerror = () => res([]);
  });
}
async function seedIfEmpty(uid) {
  const ref = doc(fs, 'teachers', uid);
  const d = await getDoc(ref);
  if (d.exists()) return;
  let students = [];
  try { students = (await DB.get('students')) || []; } catch (e) { }
  if (!students.length) students = await readOldAppStudents();
  if (students.length) { await setDoc(ref, { name: TA_SYNC.name, students, created: Date.now(), updated: Date.now() }, { merge: true }); toast('تم حفظ ' + students.length + ' طالب من جهازك في حسابك ✓', 4000); }
  else await setDoc(ref, { name: TA_SYNC.name, students: [], created: Date.now(), updated: Date.now() }, { merge: true });
}

/* ---------- modal UI ---------- */
const css = document.createElement('style');
css.textContent = `
#taModal{position:fixed;inset:0;background:#0008;z-index:200;display:flex;align-items:center;justify-content:center;padding:14px}
#taModal .card{background:#fff;border-radius:14px;padding:20px;max-width:420px;width:100%;direction:rtl;box-shadow:0 8px 30px #0004}
#taModal h2{margin:0 0 4px;color:#12304a;font-size:20px}
#taModal .sub{color:#6b7780;font-size:13px;margin-bottom:12px}
#taModal .tabs{display:flex;gap:6px;margin-bottom:12px}
#taModal .tabs button{flex:1;border:1px solid #dcd7c9;background:#f3f1ea;padding:9px;border-radius:10px;font-size:14px;cursor:pointer}
#taModal .tabs button.on{background:#12304a;color:#fff;border-color:#12304a;font-weight:700}
#taModal label{display:block;font-size:12px;color:#6b7780;margin:10px 0 3px}
#taModal input{width:100%;padding:10px 12px;border:1px solid #dcd7c9;border-radius:10px;font-size:15px;box-sizing:border-box}
#taModal .go{display:block;width:100%;margin-top:14px;background:#1fa6d8;color:#fff;border:0;border-radius:10px;padding:12px;font-size:16px;font-weight:700;cursor:pointer}
#taModal .err{color:#b3261e;font-size:13px;min-height:18px;margin-top:8px;text-align:center}
#taModal .x{float:left;background:none;border:0;font-size:18px;cursor:pointer;color:#888}
#taModal .ok{background:#e8f5e9;border:1px solid #a5d6a7;color:#1b5e20;border-radius:8px;padding:8px 10px;font-size:13px;margin-top:10px}
`;
document.head.append(css);
const modal = document.createElement('div');
modal.id = 'taModal'; modal.hidden = true;
modal.innerHTML = `
<div class="card">
  <button class="x" id="taX">✕</button>
  <div id="taOut">
    <h2>دخول المدرس</h2>
    <div class="sub">مرة واحدة بس — بعدها هيفضل مسجّل دخوله على الجهاز ده، وطلابه ونقطهم بيتحفظوا في حسابه ويظهروا على أي جهاز يدخل منه</div>
    <div class="tabs">
      <button id="taTabL" class="on">تسجيل الدخول</button>
      <button id="taTabR">إنشاء حساب جديد</button>
    </div>
    <div id="taNameW" hidden><label>اسم المدرس</label><input id="taName" placeholder="مثال: أستاذ محمد"></div>
    <label>البريد الإلكتروني</label><input id="taEmail" type="email" dir="ltr" style="text-align:left" placeholder="teacher@example.com">
    <label>كلمة السر</label><input id="taPass" type="password" dir="ltr" style="text-align:left" placeholder="٦ حروف أو أرقام على الأقل">
    <div class="err" id="taErr"></div>
    <button class="go" id="taGo">دخول</button>
  </div>
  <div id="taIn" hidden>
    <h2 id="taHello">أهلًا</h2>
    <div class="ok">✓ الطلاب والنقط بيتحفظوا في حسابك تلقائيًا — أي تعديل هيظهر على كل أجهزتك</div>
    <div class="sub" id="taMail" style="margin-top:10px" dir="ltr"></div>
    <button class="go" id="taLogout" style="background:#b3261e">تسجيل الخروج</button>
  </div>
</div>`;
document.body.append(modal);
let taMode = 'login';
function taShow(m) {
  taMode = m;
  $id('taTabL').classList.toggle('on', m === 'login'); $id('taTabR').classList.toggle('on', m === 'reg');
  $id('taNameW').hidden = m === 'login'; $id('taGo').textContent = m === 'login' ? 'دخول' : 'إنشاء الحساب'; $id('taErr').textContent = '';
}
$id('taTabL').onclick = () => taShow('login'); $id('taTabR').onclick = () => taShow('reg');
$id('taX').onclick = () => modal.hidden = true;
$id('taGo').onclick = async () => {
  const name = $id('taName').value.trim(), email = $id('taEmail').value.trim(), pass = $id('taPass').value;
  const E = $id('taErr'); E.textContent = '';
  if (!email || !pass) { E.textContent = 'اكتب البريد وكلمة السر'; return; }
  $id('taGo').disabled = true;
  try {
    if (taMode === 'reg') {
      if (!name) { E.textContent = 'اكتب اسم المدرس'; $id('taGo').disabled = false; return; }
      const c = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(c.user, { displayName: name });
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
    modal.hidden = true; toast('تم تسجيل الدخول ✓');
  } catch (e) { E.textContent = errAr(e.code); }
  $id('taGo').disabled = false;
};
$id('taLogout').onclick = async () => { await signOut(auth); modal.hidden = true; toast('تم تسجيل الخروج'); };

function paintTeacherBtn(u) {
  const b = $id('btnTeacher'); if (!b) return;
  b.textContent = u ? ('👨‍🏫 ' + (u.displayName || u.email)) : '👨‍🏫 دخول المدرس';
  b.title = u ? 'مسجّل دخولك — الطلاب محفوظين في حسابك' : 'سجّل دخولك عشان طلابك يتحفظوا في حسابك';
}
onAuthStateChanged(auth, async (u) => {
  paintTeacherBtn(u);
  if (u) {
    TA_SYNC.ready = true; TA_SYNC.uid = u.uid; TA_SYNC.name = u.displayName || u.email;
    $id('taHello').textContent = 'أهلًا ' + (u.displayName || '');
    $id('taMail').textContent = u.email;
    try { await seedIfEmpty(u.uid); } catch (e) { toast('تعذرت مزامنة الطلاب: ' + (e.message || e), 5000); }
  } else {
    TA_SYNC.ready = false; TA_SYNC.uid = null;
  }
});
const tb = $id('btnTeacher');
if (tb) tb.onclick = () => {
  const u = auth.currentUser;
  $id('taOut').hidden = !!u; $id('taIn').hidden = !u;
  if (!u) taShow('login');
  modal.hidden = false;
};
