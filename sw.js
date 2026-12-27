const V='tabarak-pro-v14';
const FILES=['./','index.html','style.css?v=20261208b','app.js?v=20261216c','tools.js?v=20261208b','pptx.js?v=20261208b','voicerec.js?v=20261208b','ocrcards.js?v=20261208b','board.js?v=20261208b','drive.js?v=20261208b','auth.js?v=20261208b','usage-log.js?v=20261208b','materials.js?v=20261217b','manifest.webmanifest','img/logo.png','img/icon-192.png','img/icon-512.png','lib/pdf.min.js','lib/pdf.worker.min.js','lib/jszip.min.js','lib/Amiri.ttf','lib/AmiriQuran.ttf','lib/UthmanicHafs.woff2','data/quran-data.js?v=20261208b','live.css?v=20261225a','live-core.js?v=20261225a','live.js?v=20261225a','present.js?v=20261225b','magnets.js?v=20261226a','timer.js?v=20261227a','autoupdate.js?v=20261227a','library.js?v=20261225d','video.js?v=20261225e'];

/* install: cache what we can, one file at a time, so a single missing file never
   stops the new build from taking over */
self.addEventListener('install',e=>{
  e.waitUntil(
    caches.open(V)
      .then(c=>Promise.all(FILES.map(f=>c.add(new Request(f,{cache:'reload'})).catch(()=>null))))
      .then(()=>self.skipWaiting())
  );
});

/* activate: drop every older cache, take over the open tabs and reload them, so the
   teacher sees the new build the next time the page comes up */
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    const ks=await caches.keys();
    const old=ks.filter(x=>x!==V);
    await Promise.all(old.map(x=>caches.delete(x)));
    await self.clients.claim();
    if(old.length){const cs=await self.clients.matchAll({type:'window'});await Promise.all(cs.map(c=>c.navigate(c.url)))}
  })());
});

self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  /* the page itself always comes from the network when there is one: a cached
     index.html is what kept the new features from showing up */
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(V).then(c=>c.put(e.request,cp)).catch(()=>{});return r}).catch(()=>caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));
});
