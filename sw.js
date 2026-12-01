const prefix='pixie-draft-lab-';
const shell=prefix+'shell-1';
const official=prefix+'riot-1';
const files=['./','./index.html','./manifest.json','./css/app.css','./js/app.js','./js/engine.js',
  './js/storage.js','./js/personal.js','./js/ui.js','./data/riot.json','./data/strategy.json',
  './assets/icon-192.png','./assets/icon-512.png','./assets/hero.jpg'];

self.addEventListener('install',event=>{
  event.waitUntil(caches.open(shell).then(cache=>cache.addAll(files.map(url=>new Request(url,{cache:'reload'})))));
});
self.addEventListener('activate',event=>{
  event.waitUntil(Promise.all([
    caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith(prefix)&&![shell,official].includes(key)).map(key=>caches.delete(key)))),
    self.clients.claim()
  ]));
});

self.addEventListener('fetch',event=>{
  const {request}=event;
  if (request.method!=='GET') return;
  const url=new URL(request.url);
  const scope=new URL(self.registration.scope);
  if (url.origin===scope.origin && url.pathname.startsWith(scope.pathname)) {
    event.respondWith(caches.open(shell).then(async cache=>{
      if (request.mode==='navigate') return await cache.match('./index.html') || fetch(request);
      return await cache.match(request) || fetch(request);
    }));
  } else if (url.origin==='https://ddragon.leagueoflegends.com') {
    event.respondWith(caches.open(official).then(async cache=>{
      const saved=await cache.match(request);
      if (saved) return saved;
      const response=await fetch(request);
      if (response.ok || response.type==='opaque') {
        try {
          const keys=await cache.keys();
          await Promise.all(keys.slice(0,Math.max(0,keys.length-249)).map(key=>cache.delete(key)));
          await cache.put(request,response.clone());
        } catch {
          // The response still works if the browser has no cache space.
        }
      }
      return response;
    }));
  }
});
