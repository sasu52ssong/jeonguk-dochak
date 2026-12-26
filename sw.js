/* 전국도착 v4m 서비스워커 — 지역 JSON 네트워크 8초 타임아웃 → 캐시 폴백 → 503 */
var CACHE = 'jeonguk-dochak-v4m';
var NET_TIMEOUT_MS = 8000;
var CORE = ['/', './', 'index.html', 'assets/app.css?v=4m', 'assets/app.js?v=4m', 'data/regions/index.json', 'data/photo_credits.json', 'icons/favicon.svg', 'manifest.webmanifest'];

function fetchWithTimeout(req, ms) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var ctrl = null;
    try { if (typeof AbortController !== 'undefined') ctrl = new AbortController(); } catch (e) { ctrl = null; }
    var timer = setTimeout(function () {
      if (done) return;
      done = true;
      try { if (ctrl) ctrl.abort(); } catch (e) {}
      reject(new Error('sw-timeout'));
    }, ms);
    var p;
    try { p = ctrl ? fetch(req, { signal: ctrl.signal }) : fetch(req); }
    catch (e) { clearTimeout(timer); done = true; reject(e); return; }
    p.then(function (r) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    }, function (err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

function cachePut(req, res) {
  try {
    var cp = res.clone();
    return caches.open(CACHE).then(function (c) { return c.put(req, cp); }).catch(function () {});
  } catch (e) { return Promise.resolve(); }
}

function regionFallback(req, netRes) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    return caches.match(new URL(req.url).pathname).then(function (hit2) {
      if (hit2) return hit2;
      if (netRes) return netRes;
      return new Response(JSON.stringify({ error: 'region_unavailable', offline: true }), {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
      });
    });
  });
}

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (ks) {
      return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);
  if (u.origin !== location.origin) return;

  // 지역 JSON: 네트워크(8초 타임아웃) → 실패 시 캐시 폴백 → 둘 다 실패 시 503
  if (u.pathname.indexOf('/data/regions/') >= 0) {
    e.respondWith(
      fetchWithTimeout(req, NET_TIMEOUT_MS).then(function (r) {
        if (r && r.ok) {
          e.waitUntil(cachePut(req, r));
          return r;
        }
        // 503 등 비정상 응답은 캐시로 폴백(캐시도 없으면 원 응답 유지)
        return regionFallback(req, r);
      }).catch(function () {
        return regionFallback(req, null);
      })
    );
    return;
  }

  // 정적 자원: 캐시 우선 → 없으면 네트워크 → 성공 시 캐시 저장
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (r) {
        if (r && r.ok) { e.waitUntil(cachePut(req, r)); }
        return r;
      }).catch(function () { return hit || Response.error(); });
    })
  );
});
