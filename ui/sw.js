/* Dentagram Static-Only Service Worker (P7)
 * Caches ONLY immutable content-hashed static assets & icons.
 * NEVER caches HTML pages, navigation responses, API calls, auth routes, or patient data (PHI/CSRF).
 */
'use strict';

var CACHE_NAME = 'dentagram-static-__UI_ASSET_HASH__';

var NEVER_CACHE_PREFIXES = [
  '/api/',
  '/account/',
  '/admin/',
  '/onboarding/',
  '/home/',
  '/patient/',
  '/dental/',
  '/calendar/',
  '/lab/',
  '/report/',
  '/patientconnect/',
  '/inventory/',
  '/expense/',
  '/settings/',
  '/social/',
  '/sw.js',
  '/ui/sw.js',
  '/manifest.webmanifest',
  '/ui/manifest.webmanifest'
];

function isCacheableStaticAsset(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  if (request.mode === 'navigate') return false;

  var accept = (request.headers.get('accept') || '').toLowerCase();
  if (accept.indexOf('text/html') !== -1) return false;

  var p = url.pathname;
  for (var i = 0; i < NEVER_CACHE_PREFIXES.length; i++) {
    if (p.indexOf(NEVER_CACHE_PREFIXES[i]) === 0) return false;
  }

  // Only cache content-hashed /ui/* bundles (requiring ?v=), immutable fonts, vendor CSS, tooth artwork, and favicon
  if (p.indexOf('/ui/') === 0) {
    if (p.indexOf('/ui/fonts/') === 0) return true;
    if (p.indexOf('/ui/icons/') === 0) return true;
    if (p === '/ui/dentagram-logo.png') return true;
    return Boolean(url.searchParams.get('v'));
  }
  if (p === '/Content/bootstrap/css/bootstrap.min.css') return true;
  if (p === '/Content/assets/fontawesome-all.min.css') return true;
  if (p.indexOf('/Content/webfonts/') === 0) return true;
  if (p.indexOf('/Content/images/dental/') === 0) return true;
  if (p === '/favicon.ico') return true;

  return false;
}

function isSafeStaticResponse(response) {
  if (!response || !response.ok || response.status !== 200) return false;
  if (response.type !== 'basic') return false;

  var cc = (response.headers.get('cache-control') || '').toLowerCase();
  if (cc.indexOf('no-store') !== -1 || cc.indexOf('private') !== -1) return false;

  var ct = (response.headers.get('content-type') || '').toLowerCase();
  if (ct.indexOf('text/html') !== -1 || ct.indexOf('application/json') !== -1) return false;

  return true;
}

var PRECACHE_LAZY_ASSETS = [
  '/ui/qr-pdf-lite.js?v=__UI_ASSET_HASH__',
  '/ui/rx-india-data.js?v=__UI_ASSET_HASH__'
];

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(
        PRECACHE_LAZY_ASSETS.map(function (u) {
          return cache.add(u).catch(function () {});
        })
      );
    }).catch(function () {})
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (k) {
            return k.indexOf('dentagram-static-') === 0 && k !== CACHE_NAME;
          })
          .map(function (k) {
            return caches.delete(k);
          })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (event) {
  var request = event.request;
  var url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return;
  }

  if (!isCacheableStaticAsset(request, url)) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.match(request).then(function (cached) {
        if (cached) return cached;
        return fetch(request).then(function (response) {
          if (isSafeStaticResponse(response)) {
            cache.put(request, response.clone());
          }
          return response;
        });
      });
    })
  );
});
