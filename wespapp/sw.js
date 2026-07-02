const CACHE = 'wespac-v1';
const ASSETS = [
  './', './index.html', './style.css', './app.js', './engine.js',
  './data/raw.json', './data/formulas.json', './data/names.json', './data/global_names.json',
  './data/form_OF.json', './data/form_F.json', './data/form_S.json', './data/score_labels.json',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(cached => cached || fetch(e.request).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => cached))
  );
});
