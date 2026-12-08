/* Tabarak Whiteboard service worker.
   Fix 2026-12-08: the previous list had a broken entry that made install fail,
   so devices stayed on the old cached page. Navigation is now network-first. */
const V='tabarak-pro-v6-f';
const CORE=['./','index.html','style.css?v=20261208b','app.js?v=20261208b','tools.js?v=20261208b','pptx.js?v=20261208b','voicerec.js?v=20261208b','ocrcards.js?v=20261208b','board.js?v=20261208b','drive.js?v=20261208b','auth.js?v=20261208b','usage-log.js?v=20261208b','materials/materials.js?v=20261208b','manifest.webmanifest','img/logo.png','img/icon-192.png','img/icon-512.png','lib/pdf.min.js','lib/pdf.worker.min.js','lib/jszip.min.js','lib/Amiri.ttf','lib/AmiriQuran.ttf','lib/UthmanicHafs.woff2','data/quran-data.js?v=20261208b'];
self.addEventListener('install',e=>{e.waitUntil((async()=>{
  const c=await caches.open(V);
  await Promise.all(CORE.map(u=>c.add(new Request(u,{cache:'reload'})).catch(()=>{})));
  await self.skipWaiting();
})())});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{
  const ks=await caches.keys();
  const old=ks.filter(x=>x!==V);
  await Promise.all(old.map(x=>caches.delete(x)));
  await self.clients.claim();
  const cs=await self.clients.matchAll({type:'window'});
  await Promise.all(cs.map(c=>{try{return c.navigate(c.url)}catch(_){return null}}));
})())});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  let u;try{u=new URL(req.url)}catch(_){return}
  if(u.origin!==location.origin)return;
  if(/\/version\.json/.test(u.pathname))return;
  const isDoc=req.mode==='navigate'||((req.headers.get('accept')||'').indexOf('text/html')>=0);
  if(isDoc){e.respondWith((async()=>{
    try{
      const r=await Promise.race([fetch(req,{cache:'reload'}),new Promise((_,rej)=>setTimeout(()=>rej(new Error('slow')),5000))]);
      if(r&&r.ok){const c=await caches.open(V);c.put('./',r.clone()).catch(()=>{});c.put('index.html',r.clone()).catch(()=>{});}
      return r;
    }catch(_){
      return (await caches.match('./'))||(await caches.match('index.html'))||Response.error();
    }
  })());return;}
  e.respondWith((async()=>{
    const hit=await caches.match(req);
    if(hit)return hit;
    try{const r=await fetch(req);if(r&&r.ok&&r.type==='basic'){const c=await caches.open(V);c.put(req,r.clone()).catch(()=>{});}return r;}
    catch(_){return Response.error();}
  })());
});
