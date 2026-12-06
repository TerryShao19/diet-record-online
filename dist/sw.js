"use strict";
const VERSION="diet-record-v15";
const CORE=["./","index.html","style.css?v=15","model.js?v=15","storage.js?v=15","app.js?v=15","import.js?v=15","manifest.json","assets/app-icon-180.png","assets/app-icon-192.png","assets/app-icon-512.png"];
const bust=url=>url+(url.includes("?")?"&":"?")+"sw="+VERSION;
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(VERSION).then(cache=>Promise.all(CORE.map(url=>
    fetch(bust(url)).then(response=>{
      if(!response.ok)throw new Error("precache failed: "+url);
      return cache.put(url,response);
    })
  ))).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    const hadOld=keys.some(key=>key!==VERSION);
    await Promise.all(keys.filter(key=>key!==VERSION).map(key=>caches.delete(key)));
    await self.clients.claim();
    if(hadOld){
      const windows=await self.clients.matchAll({type:"window"});
      await Promise.all(windows.map(client=>client.navigate(client.url).catch(()=>{})));
    }
  })());
});
self.addEventListener("fetch",event=>{
  const request=event.request;
  if(request.method!=="GET")return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin||url.pathname.startsWith("/api/"))return;
  const navigation=request.mode==="navigate";
  event.respondWith(caches.open(VERSION).then(cache=>{
    const lookup=navigation?cache.match("index.html"):cache.match(request);
    return lookup.then(hit=>{
      if(hit)return hit;
      return fetch(request).then(response=>{
        if(response.ok){
          const copy=response.clone();
          const key=navigation?"index.html":request;
          event.waitUntil(cache.put(key,copy).catch(()=>{}));
        }
        return response;
      });
    });
  }));
});
