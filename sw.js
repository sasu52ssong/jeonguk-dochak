/* 전국도착 v2 서비스워커 */
var CACHE='jeonguk-dochak-v2';
var CORE=['./','index.html','assets/app.css','assets/app.js','data/regions/index.json','icons/favicon.svg','manifest.webmanifest'];
self.addEventListener('install',function(e){e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(CORE);}).then(function(){return self.skipWaiting();}));});
self.addEventListener('activate',function(e){e.waitUntil(caches.keys().then(function(ks){return Promise.all(ks.filter(function(k){return k!==CACHE;}).map(function(k){return caches.delete(k);}));}).then(function(){return self.clients.claim();}));});
self.addEventListener('fetch',function(e){
  var req=e.request; if(req.method!=='GET') return; var u=new URL(req.url); if(u.origin!==location.origin) return;
  if(u.pathname.indexOf('/data/regions/')>=0){
    e.respondWith(fetch(req).then(function(r){if(r&&r.ok){var cp=r.clone();caches.open(CACHE).then(function(c){c.put(req,cp);});}return r;}).catch(function(){return caches.match(req);})); return;
  }
  e.respondWith(caches.match(req).then(function(hit){ if(hit) return hit; return fetch(req).then(function(r){ if(r&&r.ok){var cp=r.clone();caches.open(CACHE).then(function(c){c.put(req,cp);});} return r; }).catch(function(){return hit||Response.error();}); }));
});
