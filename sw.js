// オフラインでも遊べるようにする。
// つながるときは新しい版を取りに行き（2.5秒まで待つ）、だめなら手元の控えを返す。
const VERSION = 'tomoshibi-v1';
const FILES = [
  './', 'index.html', 'style.css', 'app.js', 'engine.js', 'worker.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = await cache.match(req, { ignoreSearch: true });
    const key = req.url.split('?')[0]; // ?以降がちがっても同じ控えを使う
    // 元の要求（req）ではなく URL で取りに行く。ページ本体の要求に設定を足して使い回すと、
    // 受け付けないブラウザがあり、その場合は古い控えを出し続けてしまうため。
    const fresh = fetch(key, { cache: 'no-cache' }).then(res => {
      if (res && res.ok) cache.put(key, res.clone());
      return res;
    });
    if (!hit) return fresh;
    fresh.catch(() => {}); // 待ち時間のあとで失敗しても騒がない
    const timeout = new Promise(resolve => setTimeout(() => resolve(null), 2500));
    try {
      const res = await Promise.race([fresh, timeout]);
      return (res && res.ok) ? res : hit;
    } catch (err) {
      return hit;
    }
  })());
});
