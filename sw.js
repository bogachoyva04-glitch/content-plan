const V='plan-7f816b7221',F=['./','site.js','manifest.json','icons/icon-192.png','fonts/golos-text-cyrillic-wght-normal.woff2','fonts/golos-text-latin-wght-normal.woff2','fonts/unbounded-cyrillic-600-normal.woff2','fonts/unbounded-latin-600-normal.woff2'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
 /* Если GitHub Pages отвечает дольше 3 секунд, открывается сохраненная версия. */
 e.respondWith((async()=>{const c=await caches.open(V),k=e.request.mode==='navigate'?'./':e.request,old=await c.match(k,{ignoreSearch:true}),net=fetch(e.request).then(r=>{if(r.ok)c.put(k,r.clone());return r});
 if(!old)return net;net.catch(()=>{});return Promise.race([net.then(r=>r.ok?r:old).catch(()=>old),new Promise(r=>setTimeout(()=>r(old),3000))])})())});
