"use strict";
// GitHub Pages の他のツールや、画像の blob URL はキャッシュ対象にしない。
importScripts("./sw-assets.js");
const scope=self.registration.scope;
const prefix="hiden-checker:"+scope+":";
const current=prefix+RELEASE;
const entries=new Map(APP_FILES.map(path=>{
  const url=new URL(path,scope);
  return [url.pathname,url.href];
}));
const start=new URL(scope).pathname;
entries.set(start,entries.get(start+"index.html"));
self.addEventListener("install",event=>{
  // 全ファイルが揃わなければ新しい版に切り替えない。使用中の版のキャッシュは残す。
  event.waitUntil(caches.open(current).then(cache=>cache.addAll(
    APP_FILES.map(path=>new Request(new URL(path,scope),{cache:"reload"}))
  )));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith(prefix)&&k!==current).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("message",event=>{
  if(event.data==="activate")event.waitUntil(self.skipWaiting());
});
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET"||req.headers.has("range"))return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  const key=entries.get(url.pathname);
  if(!key)return;
  event.respondWith((async()=>{
    const cache=await caches.open(current);
    const hit=await cache.match(key);
    if(hit)return hit;
    // OSが一部のデータを解放した場合は同じ配信元からそのファイルを補う。
    const response=await fetch(key);
    if(response.ok)await cache.put(key,response.clone()).catch(()=>{});
    return response;
  })());
});
