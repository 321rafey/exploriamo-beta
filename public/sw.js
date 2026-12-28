const CACHE='tour-shell-18';
self.addEventListener('install', e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['/','/app.js','/locale.js','/design.css','/icon.svg','/manifest.webmanifest','/brand/logo.png','/brand/countryside.webp','/brand/partners.png','/brand/hatton.otf','/brand/hatton-bold.otf','/photos/credits.json','/tour-catalogue.json','/photos/campo.webp','/photos/gaia.webp','/photos/baptistry.webp','/photos/facciatone.webp','/photos/duomo.webp','/photos/scala.webp','/photos/via.webp','/photos/domenico.webp'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tour-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method==='GET' && new URL(e.request.url).origin===location.origin && !new URL(e.request.url).pathname.startsWith('/api/') && new URL(e.request.url).pathname!=='/contact/whatsapp')
 {
  const path=new URL(e.request.url).pathname;
  const shell=path==='/'||/\.(?:js|css|webmanifest)$/.test(path);
  e.respondWith(shell?fetch(e.request,{cache:'no-store'}).then(async response=>{
   if(response.ok){const cache=await caches.open(CACHE);await cache.put(e.request,response.clone())}
   return response
  }).catch(()=>caches.match(e.request)):caches.match(e.request).then(hit=>hit||fetch(e.request)));
 }
});
