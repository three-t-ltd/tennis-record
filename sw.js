// Service Worker ― アプリ本体をキャッシュしてオフライン起動を可能にする
const CACHE = 'tennis-rec-v12';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/store.js',
  './js/scoring.js',
  './js/stats.js',
  './js/config.js',
  './manifest.webmanifest',
  './icons/icon.svg',
];

self.addEventListener('install', (e) => {
  // {cache:'reload'} でHTTPキャッシュを迂回し、更新時に必ず最新を取り込む
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(ASSETS.map(u => c.add(new Request(u, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // 同一オリジンのみ対象（Firebase等の外部通信は素通し）
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;

  // ネットワーク優先：常に最新を取得し、成功時はキャッシュも更新。
  // オフライン等でネットワークが使えない時だけキャッシュを返す。
  e.respondWith(
    fetch(e.request).then(resp => {
      if (resp && resp.status === 200 && resp.type === 'basic') {
        const clone = resp.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone));
      }
      return resp;
    }).catch(() => caches.match(e.request).then(c => c || caches.match('./index.html')))
  );
});
