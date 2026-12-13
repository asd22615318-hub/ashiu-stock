const CACHE='ashiu-pwa-v1';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys()) if(key.startsWith('ashiu-pwa-')&&key!==CACHE) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope)) return;
  // Never serve cached market data as current; only cache the application shell.
  const shell=req.mode==='navigate'||/\.(js|css|svg|webmanifest)$/.test(url.pathname);
  if(!shell)return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(req,{cache:'no-cache'});
      if(response.ok&&!response.redirected) await cache.put(req,response.clone()).catch(()=>{});
      return response;
    }catch(error){
      const saved=await cache.match(req);
      if(saved)return saved;
      return new Response('目前離線，請連線後重新載入。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    }
  })());
});