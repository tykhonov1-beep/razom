const V='fw-v1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;
  const data=u.pathname.startsWith('/fw/')||u.pathname.endsWith('.png');
  if(data){ // stale-while-revalidate
    e.respondWith(caches.open(V).then(c=>c.match(e.request).then(h=>{const n=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(()=>h);return h||n})));
    return;
  }
  e.respondWith(fetch(e.request).then(r=>{
    if(r.ok&&(u.pathname==='/'||u.pathname.endsWith('.html')||u.pathname.startsWith('/p/'))){const c=r.clone();caches.open(V).then(x=>x.put(u.pathname.startsWith('/p/')?'/':e.request,c))}
    return r}).catch(()=>caches.match(e.request).then(h=>h||caches.match('/'))));
});
