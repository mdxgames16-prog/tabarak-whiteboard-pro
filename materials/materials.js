window.MATERIALS = {"sections": [{"title": "ماتيريال إسلامي", "groups": [{"icon": "🕌", "title": "الأربعون النووية", "items": [{"file": "materials/nawawi-00.pptx", "title": "المقدمة · Introduction"}, {"file": "materials/nawawi-01.pptx", "title": "الحديث 1 · Hadith 1"}, {"file": "materials/nawawi-02.pptx", "title": "الحديث 2 · Hadith 2"}, {"file": "materials/nawawi-03.pptx", "title": "الحديث 3 · Hadith 3"}, {"file": "materials/nawawi-04.pptx", "title": "الحديث 4 · Hadith 4"}, {"file": "materials/nawawi-05.pptx", "title": "الحديث 5 · Hadith 5"}, {"file": "materials/nawawi-06.pptx", "title": "الحديث 6 · Hadith 6"}, {"file": "materials/nawawi-07.pptx", "title": "الحديث 7 · Hadith 7"}, {"file": "materials/nawawi-08.pptx", "title": "الحديث 8 · Hadith 8"}, {"file": "materials/nawawi-09.pptx", "title": "الحديث 9 · Hadith 9"}, {"file": "materials/nawawi-10.pptx", "title": "الحديث 10 · Hadith 10"}, {"file": "materials/nawawi-11.pptx", "title": "الحديث 11 · Hadith 11"}, {"file": "materials/nawawi-12.pptx", "title": "الحديث 12 · Hadith 12"}, {"file": "materials/nawawi-13.pptx", "title": "الحديث 13 · Hadith 13"}, {"file": "materials/nawawi-14.pptx", "title": "الحديث 14 · Hadith 14"}, {"file": "materials/nawawi-15.pptx", "title": "الحديث 15 · Hadith 15"}, {"file": "materials/nawawi-16.pptx", "title": "الحديث 16 · Hadith 16"}, {"file": "materials/nawawi-17.pptx", "title": "الحديث 17 · Hadith 17"}, {"file": "materials/nawawi-18.pptx", "title": "الحديث 18 · Hadith 18"}, {"file": "materials/nawawi-19.pptx", "title": "الحديث 19 · Hadith 19"}, {"file": "materials/nawawi-20.pptx", "title": "الحديث 20 · Hadith 20"}, {"file": "materials/nawawi-21.pptx", "title": "الحديث 21 · Hadith 21"}, {"file": "materials/nawawi-22.pptx", "title": "الحديث 22 · Hadith 22"}, {"file": "materials/nawawi-23.pptx", "title": "الحديث 23 · Hadith 23"}, {"file": "materials/nawawi-24.pptx", "title": "الحديث 24 · Hadith 24"}, {"file": "materials/nawawi-25.pptx", "title": "الحديث 25 · Hadith 25"}, {"file": "materials/nawawi-26.pptx", "title": "الحديث 26 · Hadith 26"}, {"file": "materials/nawawi-27.pptx", "title": "الحديث 27 · Hadith 27"}, {"file": "materials/nawawi-28.pptx", "title": "الحديث 28 · Hadith 28"}, {"file": "materials/nawawi-29.pptx", "title": "الحديث 29 · Hadith 29"}, {"file": "materials/nawawi-30.pptx", "title": "الحديث 30 · Hadith 30"}, {"file": "materials/nawawi-31.pptx", "title": "الحديث 31 · Hadith 31"}, {"file": "materials/nawawi-32.pptx", "title": "الحديث 32 · Hadith 32"}, {"file": "materials/nawawi-33.pptx", "title": "الحديث 33 · Hadith 33"}, {"file": "materials/nawawi-34.pptx", "title": "الحديث 34 · Hadith 34"}, {"file": "materials/nawawi-35.pptx", "title": "الحديث 35 · Hadith 35"}, {"file": "materials/nawawi-36.pptx", "title": "الحديث 36 · Hadith 36"}, {"file": "materials/nawawi-37.pptx", "title": "الحديث 37 · Hadith 37"}, {"file": "materials/nawawi-38.pptx", "title": "الحديث 38 · Hadith 38"}, {"file": "materials/nawawi-39.pptx", "title": "الحديث 39 · Hadith 39"}, {"file": "materials/nawawi-40.pptx", "title": "الحديث 40 · Hadith 40"}, {"file": "materials/nawawi-41.pptx", "title": "الحديث 41 · Hadith 41"}, {"file": "materials/nawawi-42.pptx", "title": "الحديث 42 · Hadith 42"}]}, {"icon": "📕", "title": "كتب إسلامية", "items": [{"file": "materials/mushaf-madinah.pdf", "title": "مصحف المدينة · PDF"}, {"file": "materials/safina.pdf", "title": "سفينة النجاة · كتاب الدراسة"}, {"file": "materials/umrah.pdf", "title": "العمرة · شرائح تبارك"}, {"quran": true, "title": "المصحف · القرآن الكريم"}]}]}, {"title": "ماتيريال عادي", "groups": [{"icon": "🗣️", "title": "اللغة العربية", "items": [{"file": "materials/noor-al-bayan.pdf", "title": "نور البيان"}, {"file": "materials/fath-al-rahman.pdf", "title": "فتح الرحمن"}]}]}]};

(function () {
  'use strict';
  async function openMaterial(m) {
    try {
      if (m.quran) { openQuran(); return; }
      const ext = m.file.slice(m.file.lastIndexOf('.'));
      const name = m.title + ext;
      let files = await DB.listFiles();
      let rec = files.find(f => f.name === name);
      if (!rec) {
        toast('بيحمّل «' + m.title + '» أول مرة بس…', 6000);
        const resp = await fetch(m.file);
        if (!resp.ok) throw new Error('net ' + resp.status);
        const blob = await resp.blob();
        await addFiles([new File([blob], name)]);
        files = await DB.listFiles();
        rec = files.find(f => f.name === name);
      }
      if (rec) openDoc(rec.id);
    } catch (e) { toast('مقدرتش أفتح الكتاب — جرّب تاني وانت متصل بالنت', 5000); }
  }
  function init() {
    const host = document.getElementById('shelf');
    if (!host || !window.MATERIALS) return;
    window.MATERIALS.sections.forEach(sec => {
      const h = document.createElement('div'); h.className = 'shelfsec'; h.textContent = sec.title; host.appendChild(h);
      if (!sec.groups.length) {
        const ph = document.createElement('div'); ph.className = 'shelfempty'; ph.textContent = 'قريباً'; host.appendChild(ph);
      }
      sec.groups.forEach(g => {
        const det = document.createElement('details'); det.className = 'shelfgroup';
        const sum = document.createElement('summary');
        sum.textContent = g.icon + ' ' + g.title + ' (' + g.items.length + ')';
        det.appendChild(sum);
        g.items.forEach(m => {
          const b = document.createElement('button'); b.className = 'gdbtn shelfitem'; b.textContent = m.title;
          b.onclick = () => openMaterial(m);
          det.appendChild(b);
        });
        host.appendChild(det);
      });
    });
  }
  document.addEventListener('DOMContentLoaded', init);
})();
