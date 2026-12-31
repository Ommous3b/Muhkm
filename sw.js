/* محكم service worker: opens with no connection, and still fetches new content */
const CACHE = 'muhkam-shell-7b2d94e1';
const SHELL = [
  './', './index.html', './data.json', './adhkar.json',
  './icon-192.png', './icon-512.png', './apple-touch-icon.png', './manifest.webmanifest'
];
const JUZ = [];
for (let j = 1; j <= 30; j++) JUZ.push('./mushaf/juz-' + (j < 10 ? '0' + j : j) + '.json');
/* خط كل صفحة من مصحف المدينة: من غيرهم الصفحة اللي ما اتفتحتش قبل كده ما تبانش بخط المطبوع */
const FONTS = [];
for (let p = 1; p <= 604; p++) FONTS.push('./fonts/p' + p + '.woff2');

/* one key per file, whatever query string the page used to ask for it */
function canon(req) {
  const u = new URL(req.url);
  return new Request(u.origin + u.pathname);
}
function keep(req, res) {
  if (!res || !res.ok) return res;
  const copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(canon(req), copy); }).catch(function () {});
  return res;
}

self.addEventListener('install', function (event) {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return Promise.all(SHELL.map(function (url) {
        return cache.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
    })
  );
});

/* بعد ما التطبيق يشتغل: ننزّل الأجزاء كلها. خطوط الصفحات بتتنزّل جزء جزء لما الجزء يتفتح */
function fillFonts() {
  return caches.open(CACHE).then(function (cache) {
    return FONTS.reduce(function (chain, url) {
      return chain.then(function () {
        return cache.match(url).then(function (hit) {
          if (hit) return;
          return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
            if (res && res.ok) return cache.put(url, res);
          }).catch(function () {});
        });
      });
    }, Promise.resolve());
  }).catch(function () {});
}
function fillMushaf() {
  return caches.open(CACHE).then(function (cache) {
    return JUZ.reduce(function (chain, url) {
      return chain.then(function () {
        return cache.match(url).then(function (hit) {
          if (hit) return;
          return fetch(new Request(url, { cache: 'reload' })).then(function (res) {
            if (res && res.ok) return cache.put(url, res);
          }).catch(function () {});
        });
      });
    }, Promise.resolve());
  }).catch(function () {});
}

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
      .then(function () { return fillMushaf(); })
  );
});

self.addEventListener('fetch', function (event) {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* the build stamp must always come from the network */
  if (url.pathname.endsWith('/version.json')) return;

  /* mushaf pages: offline first, then the network */
  if (url.pathname.indexOf('/mushaf/') >= 0) {
    event.respondWith(
      caches.match(canon(req), { ignoreSearch: true }).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) { return keep(req, res); })
          .catch(function () { return Response.error(); });
      })
    );
    return;
  }

  /* content: always try the network first, fall back to the last copy seen */
  if (url.pathname.endsWith('/data.json') || url.pathname.endsWith('/adhkar.json')) {
    event.respondWith(
      fetch(req).then(function (res) { return keep(req, res); })
        .catch(function () {
          return caches.match(canon(req), { ignoreSearch: true }).then(function (hit) { return hit || Response.error(); });
        })
    );
    return;
  }

  /* pages: network first, so an online open always gets the new version;
     the last copy seen is what opens when there is no connection */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        const copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put('./index.html', copy); }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./') || Response.error();
        });
      })
    );
    return;
  }

  /* icons, manifest and anything else local: offline first, then the network */
  event.respondWith(
    caches.match(canon(req), { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) { return keep(req, res); })
        .catch(function () { return Response.error(); });
    })
  );
});
